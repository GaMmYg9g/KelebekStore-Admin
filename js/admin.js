
"use strict";

// =====================================
// KELEBEKSTORE - PANEL ADMINISTRATIVO
// =====================================

const $ = (id) => document.getElementById(id);

let products = [];
let categories = [];
let offers = [];

const BUCKET = "product-images";

// ---------- VISTA PREVIA DE IMAGEN ----------

let previewObjectURL = null;

function showImagePreview(url) {
  const image = $("image-preview");
  const container = $("image-preview-container");

  if (!image || !container || !url) return;

  image.src = url;
  container.hidden = false;
}

function clearImagePreview() {
  if (previewObjectURL) {
    URL.revokeObjectURL(previewObjectURL);
    previewObjectURL = null;
  }

  const image = $("image-preview");
  const container = $("image-preview-container");

  if (image) image.removeAttribute("src");
  if (container) container.hidden = true;
}

if ($("product-image")) {
  $("product-image").addEventListener("change", () => {
    const file = $("product-image").files[0];

    if (previewObjectURL) {
      URL.revokeObjectURL(previewObjectURL);
      previewObjectURL = null;
    }

    if (!file) {
      clearImagePreview();
      return;
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif"
    ];

    if (
      !allowedTypes.includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      clearImagePreview();

      message(
        "product-message",
        "La imagen debe ser JPG, PNG, WEBP o AVIF y pesar máximo 5 MB."
      );

      $("product-image").value = "";
      return;
    }

    previewObjectURL = URL.createObjectURL(file);
    showImagePreview(previewObjectURL);
    message("product-message", "");
  });
}

// ---------- UTILIDADES ----------

function message(id, text) {
  const element = $(id);
  if (element) element.textContent = text;
}

function slugify(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function money(value) {
  return Number(value).toFixed(2);
}

function formatPrices(product) {
  const prices = [];

  if (product.price !== null && product.price !== undefined) {
    prices.push(`${money(product.price)} CUP`);
  }

  if (product.price_usd !== null && product.price_usd !== undefined) {
    prices.push(`${money(product.price_usd)} USD`);
  }

  return prices.length ? prices.join(" · ") : "Sin precio";
}

function publicImage(path) {
  if (!path) return "";

  return db.storage
    .from(BUCKET)
    .getPublicUrl(path).data.publicUrl;
}

function showLogin() {
  $("login-section").classList.remove("hidden");
  $("admin-section").classList.add("hidden");
}

function showAdmin(user) {
  $("login-section").classList.add("hidden");
  $("admin-section").classList.remove("hidden");
  $("admin-email").textContent = user.email || "";
}

// ---------- AUTENTICACIÓN ----------

async function checkAdmin() {
  const { data: { session }, error } =
    await db.auth.getSession();

  if (error || !session) {
    showLogin();
    return;
  }

  const { data, error: permissionError } =
    await db.rpc("is_admin");

  if (permissionError || data !== true) {
    await db.auth.signOut();
    showLogin();

    message(
      "login-message",
      "Esta cuenta no tiene permisos de administrador."
    );

    return;
  }

  showAdmin(session.user);
  await loadAll();
}

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = $("email").value.trim();
  const password = $("password").value;

  message("login-message", "Comprobando acceso...");

  const { error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    message(
      "login-message",
      "No se pudo iniciar sesión. Revisa tus datos y permisos."
    );

    return;
  }

  await checkAdmin();
});

$("logout-button").addEventListener("click", async () => {
  await db.auth.signOut();
  showLogin();
  message("login-message", "Sesión cerrada.");
});

db.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") showLogin();
});

// ---------- PESTAÑAS ----------

document.querySelectorAll(".tab").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((tab) => {
      tab.classList.remove("active");
    });

    document.querySelectorAll(".tab-content").forEach((section) => {
      section.classList.add("hidden");
    });

    button.classList.add("active");
    $(button.dataset.tab + "-tab").classList.remove("hidden");
  });
});

// ---------- CARGA GENERAL ----------

async function loadAll() {
  await loadCategories();
  await loadProducts();
  await loadOffers();
}

async function loadCategories() {
  const { data, error } = await db
    .from("categories")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name");

  if (error) {
    $("categories-list").textContent =
      "No se pudieron cargar las categorías.";
    return;
  }

  categories = data || [];
  renderCategories();
  fillCategorySelect();
}

async function loadProducts() {
  const { data, error } = await db
    .from("products")
    .select("*, categories(name)")
    .order("created_at", { ascending: false });

  if (error) {
    $("products-list").textContent =
      "No se pudieron cargar los productos.";
    return;
  }

  products = data || [];
  renderProducts();
  fillOfferProductSelect();
}

async function loadOffers() {
  const { data, error } = await db
    .from("offers")
    .select("*, products(name)")
    .order("created_at", { ascending: false });

  if (error) {
    $("offers-list").textContent =
      "No se pudieron cargar las ofertas.";
    return;
  }

  offers = data || [];
  renderOffers();
}

// ---------- CATEGORÍAS ----------

function fillCategorySelect() {
  $("product-category").innerHTML =
    '<option value="">Sin categoría</option>' +
    categories.map((category) =>
      `<option value="${category.id}">${escapeHTML(category.name)}</option>`
    ).join("");
}

function renderCategories() {
  const container = $("categories-list");

  if (!categories.length) {
    container.textContent = "Todavía no hay categorías.";
    return;
  }

  container.innerHTML = categories.map((category) => `
    <div class="item-row">
      <div class="item-info">
        <strong>${escapeHTML(category.name)}</strong>
        <small>${category.is_active ? "Activa" : "Inactiva"}</small>
      </div>
      <div class="item-actions">
        <button data-edit-category="${category.id}">Editar</button>
        <button class="danger"
          data-delete-category="${category.id}">Eliminar</button>
      </div>
    </div>
  `).join("");
}

$("new-category-button").addEventListener("click", () => {
  $("category-form").reset();
  $("category-id").value = "";
  $("category-active").checked = true;
  $("category-form").classList.remove("hidden");
  message("category-message", "");
});

$("cancel-category").addEventListener("click", () => {
  $("category-form").classList.add("hidden");
});

$("category-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = $("category-name").value.trim();

  if (!name) return;

  const id = $("category-id").value;

  const record = {
    name,
    slug: slugify(name),
    description: $("category-description").value.trim(),
    is_active: $("category-active").checked
  };

  message("category-message", "Guardando...");

  const result = id
    ? await db.from("categories").update(record).eq("id", id)
    : await db.from("categories").insert(record);

  if (result.error) {
    message(
      "category-message",
      "Error al guardar la categoría: " + result.error.message
    );

    return;
  }

  $("category-form").classList.add("hidden");
  await loadCategories();
  message("category-message", "Categoría guardada.");
});

$("categories-list").addEventListener("click", async (event) => {
  const editId = event.target.dataset.editCategory;
  const deleteId = event.target.dataset.deleteCategory;

  if (editId) {
    const category = categories.find((item) => item.id === editId);
    if (!category) return;

    $("category-id").value = category.id;
    $("category-name").value = category.name;
    $("category-description").value = category.description || "";
    $("category-active").checked = category.is_active;
    $("category-form").classList.remove("hidden");
  }

  if (deleteId && confirm("¿Eliminar esta categoría?")) {
    const { error } = await db
      .from("categories")
      .delete()
      .eq("id", deleteId);

    if (error) {
      alert("No se pudo eliminar: " + error.message);
      return;
    }

    await loadCategories();
    await loadProducts();
  }
});

// ---------- PRODUCTOS ----------

function renderProducts() {
  const container = $("products-list");

  if (!products.length) {
    container.textContent = "Todavía no hay productos.";
    return;
  }

  container.innerHTML = products.map((product) => {
    const image = publicImage(product.image_path);

    return `
      <div class="item-row">
        <div class="product-line">
          ${image
            ? `<img class="product-thumb"
                src="${escapeHTML(image)}" alt="">`
            : `<div class="product-thumb"></div>`}
          <div class="item-info">
            <strong>${escapeHTML(product.name)}</strong>
            <small>${escapeHTML(formatPrices(product))}</small>
            <small>
              ${escapeHTML(product.categories?.name || "Sin categoría")}
            </small>
            <br>
            <span class="status ${product.is_active ? "" : "off"}">
              ${product.is_active ? "Visible" : "Oculto"}
            </span>
            <span class="status ${product.is_available ? "" : "off"}">
              ${product.is_available ? "Disponible" : "Agotado"}
            </span>
          </div>
        </div>
        <div class="item-actions">
          <button data-edit-product="${product.id}">Editar</button>
          <button class="danger"
            data-delete-product="${product.id}">Eliminar</button>
        </div>
      </div>
    `;
  }).join("");
}

$("new-product-button").addEventListener("click", () => {
  $("product-form").reset();
  $("product-id").value = "";
  $("product-soldout").checked = false;
  $("product-active").checked = true;
  $("product-form-title").textContent = "Nuevo producto";

  clearImagePreview();

  $("product-form").classList.remove("hidden");
  message("product-message", "");
});

$("cancel-product").addEventListener("click", () => {
  $("product-form").classList.add("hidden");
  clearImagePreview();
});

$("product-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const id = $("product-id").value;
  const name = $("product-name").value.trim();

  const cupValue = $("product-price").value.trim();
  const usdValue = $("product-price-usd").value.trim();

  const price = cupValue === "" ? null : Number(cupValue);
  const priceUSD = usdValue === "" ? null : Number(usdValue);

  if (!name) {
    message("product-message", "Escribe el nombre del producto.");
    return;
  }

  if (price === null && priceUSD === null) {
    message(
      "product-message",
      "Debes introducir al menos un precio: CUP o USD."
    );
    return;
  }

  if (
    (price !== null && (!Number.isFinite(price) || price < 0)) ||
    (priceUSD !== null && (!Number.isFinite(priceUSD) || priceUSD < 0))
  ) {
    message(
      "product-message",
      "Los precios deben ser números válidos y no negativos."
    );
    return;
  }

  message("product-message", "Guardando producto...");

  const oldProduct = products.find((item) => item.id === id);
  let imagePath = oldProduct?.image_path || null;
  const file = $("product-image").files[0];

  if (file) {
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif"
    ];

    if (!allowedTypes.includes(file.type) || file.size > 5 * 1024 * 1024) {
      message(
        "product-message",
        "La imagen debe ser JPG, PNG, WEBP o AVIF y pesar máximo 5 MB."
      );

      return;
    }

    const extension = file.name.split(".").pop().toLowerCase();
    const path = `${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await db.storage
      .from(BUCKET)
      .upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type
      });

    if (uploadError) {
      message(
        "product-message",
        "No se pudo subir la imagen: " + uploadError.message
      );

      return;
    }

    imagePath = path;
  }

  const record = {
    category_id: $("product-category").value || null,
    name,
    slug: slugify(name),
    description: $("product-description").value.trim(),
    price,
    price_usd: priceUSD,
    image_path: imagePath,
    is_available: !$("product-soldout").checked,
    is_active: $("product-active").checked
  };

  const result = id
    ? await db.from("products").update(record).eq("id", id)
    : await db.from("products").insert(record);

  if (result.error) {
    message(
      "product-message",
      "Error al guardar: " + result.error.message
    );

    return;
  }

  $("product-form").classList.add("hidden");
  $("product-form").reset();
  $("product-id").value = "";

  clearImagePreview();

  await loadProducts();
  message("product-message", "Producto guardado correctamente.");
});

$("products-list").addEventListener("click", async (event) => {
  const editId = event.target.dataset.editProduct;
  const deleteId = event.target.dataset.deleteProduct;

  if (editId) {
    const product = products.find((item) => item.id === editId);
    if (!product) return;

    $("product-id").value = product.id;
    $("product-name").value = product.name;
    $("product-category").value = product.category_id || "";
    $("product-description").value = product.description || "";

    $("product-price").value = product.price ?? "";
    $("product-price-usd").value = product.price_usd ?? "";

    $("product-soldout").checked = !product.is_available;
    $("product-active").checked = product.is_active;
    $("product-image").value = "";

    if (product.image_path) {
      clearImagePreview();
      showImagePreview(publicImage(product.image_path));
    } else {
      clearImagePreview();
    }

    $("product-form-title").textContent = "Editar producto";
    $("product-form").classList.remove("hidden");
    message("product-message", "");
  }

  if (deleteId && confirm("¿Eliminar este producto definitivamente?")) {
    const product = products.find((item) => item.id === deleteId);

    const { error } = await db
      .from("products")
      .delete()
      .eq("id", deleteId);

    if (error) {
      alert("No se pudo eliminar: " + error.message);
      return;
    }

    if (product?.image_path) {
      await db.storage.from(BUCKET).remove([product.image_path]);
    }

    await loadProducts();
  }
});

// ---------- OFERTAS ----------

function fillOfferProductSelect() {
  $("offer-product").innerHTML = products.map((product) => `
    <option value="${product.id}">
      ${escapeHTML(product.name)}
    </option>
  `).join("");
}

function renderOffers() {
  const container = $("offers-list");

  if (!offers.length) {
    container.textContent = "Todavía no hay ofertas.";
    return;
  }

  container.innerHTML = offers.map((offer) => `
    <div class="item-row">
      <div class="item-info">
        <strong>${escapeHTML(offer.title)}</strong>
        <small>
          ${escapeHTML(offer.products?.name || "Producto")}
          · ${offer.discount_percent}% de descuento
        </small>
        <br>
        <span class="status ${offer.is_active ? "" : "off"}">
          ${offer.is_active ? "Activa" : "Inactiva"}
        </span>
      </div>
      <div class="item-actions">
        <button data-edit-offer="${offer.id}">Editar</button>
        <button class="danger"
          data-delete-offer="${offer.id}">Eliminar</button>
      </div>
    </div>
  `).join("");
}

$("new-offer-button").addEventListener("click", () => {
  $("offer-form").reset();
  $("offer-id").value = "";
  $("offer-active").checked = true;
  $("offer-form").classList.remove("hidden");
  message("offer-message", "");
});

$("cancel-offer").addEventListener("click", () => {
  $("offer-form").classList.add("hidden");
});

$("offer-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const start = new Date($("offer-start").value);
  const end = new Date($("offer-end").value);
  const discount = Number($("offer-discount").value);

  if (
    !Number.isFinite(discount) ||
    discount < 0 ||
    discount > 100 ||
    end <= start
  ) {
    message(
      "offer-message",
      "Revisa el descuento y las fechas de la oferta."
    );

    return;
  }

  const record = {
    product_id: $("offer-product").value,
    title: $("offer-title").value.trim(),
    discount_percent: discount,
    start_at: start.toISOString(),
    end_at: end.toISOString(),
    is_active: $("offer-active").checked
  };

  message("offer-message", "Guardando oferta...");

  const id = $("offer-id").value;

  const result = id
    ? await db.from("offers").update(record).eq("id", id)
    : await db.from("offers").insert(record);

  if (result.error) {
    message(
      "offer-message",
      "Error al guardar la oferta: " + result.error.message
    );

    return;
  }

  $("offer-form").classList.add("hidden");
  await loadOffers();
});

$("offers-list").addEventListener("click", async (event) => {
  const editId = event.target.dataset.editOffer;
  const deleteId = event.target.dataset.deleteOffer;

  if (editId) {
    const offer = offers.find((item) => item.id === editId);
    if (!offer) return;

    $("offer-id").value = offer.id;
    $("offer-product").value = offer.product_id;
    $("offer-title").value = offer.title;
    $("offer-discount").value = offer.discount_percent;
    $("offer-start").value = offer.start_at.slice(0, 16);
    $("offer-end").value = offer.end_at.slice(0, 16);
    $("offer-active").checked = offer.is_active;
    $("offer-form").classList.remove("hidden");
  }

  if (deleteId && confirm("¿Eliminar esta oferta?")) {
    const { error } = await db
      .from("offers")
      .delete()
      .eq("id", deleteId);

    if (error) {
      alert("No se pudo eliminar: " + error.message);
      return;
    }

    await loadOffers();
  }
});

// ---------- INICIO ----------

checkAdmin();
