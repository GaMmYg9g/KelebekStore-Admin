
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

// Genera un slug que no esté utilizado por otro producto.
// Permite nombres iguales sin modificar el nombre visible.
async function findUniqueProductSlug(name, excludeId = "") {
  const base = slugify(name) || "producto";
  let candidate = base;
  let suffix = 2;

  while (true) {
    let query = db
      .from("products")
      .select("id")
      .eq("slug", candidate)
      .limit(1);

    if (excludeId) {
      query = query.neq("id", excludeId);
    }

    const { data, error } = await query;

    if (error) {
      throw new Error("No se pudo comprobar el identificador del producto: " + error.message);
    }

    if (!data || data.length === 0) {
      return candidate;
    }

    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
}

function isProductSlugConflict(error) {
  if (!error) return false;

  const errorText = [
    error.message || "",
    error.details || "",
    error.hint || ""
  ].join(" ");

  return error.code === "23505" && errorText.includes("products_slug_key");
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

// ---------- SUPABASE ----------

const db = window.supabase.createClient(
  window.KELEBEK_CONFIG.supabaseUrl,
  window.KELEBEK_CONFIG.supabaseKey
);

// ---------- AUTENTICACIÓN ----------

async function checkAdmin() {
  const {
    data: { session }
  } = await db.auth.getSession();

  if (!session) {
    window.location.href = "./index.html";
    return;
  }

  const { data: isAdmin, error } = await db.rpc("is_admin");

  if (error || !isAdmin) {
    await db.auth.signOut();
    window.location.href = "./index.html";
    return;
  }

  const userEmail = $("admin-email");
  if (userEmail) {
    userEmail.textContent = session.user.email || "";
  }

  await loadCategories();
  await loadProducts();
  await loadOffers();
}

$("logout-button").addEventListener("click", async () => {
  await db.auth.signOut();
  window.location.href = "./index.html";
});

// ---------- NAVEGACIÓN ----------

document.querySelectorAll("[data-section]").forEach((button) => {
  button.addEventListener("click", () => {
    const section = button.dataset.section;

    document.querySelectorAll("[data-section]").forEach((item) => {
      item.classList.toggle("active", item === button);
    });

    document.querySelectorAll(".admin-section").forEach((item) => {
      item.classList.toggle(
        "active",
        item.id === `${section}-section`
      );
    });
  });
});

// ---------- CATEGORÍAS ----------

async function loadCategories() {
  const { data, error } = await db
    .from("categories")
    .select("*")
    .order("name");

  if (error) {
    message("category-message", "Error al cargar categorías: " + error.message);
    return;
  }

  categories = data || [];

  const select = $("product-category");
  if (select) {
    select.innerHTML = `
      <option value="">Sin categoría</option>
      ${categories.map((category) => `
        <option value="${category.id}">
          ${escapeHTML(category.name)}
        </option>
      `).join("")}
    `;
  }

  renderCategories();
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
    description: $("product-description").value.trim(),
    price,
    price_usd: priceUSD,
    image_path: imagePath,
    is_available: !$("product-soldout").checked,
    is_active: $("product-active").checked
  };

  let result = null;
  let saved = false;

  // Reintenta si dos administradores guardan productos con el mismo nombre
  // prácticamente al mismo tiempo y ambos intentan usar el mismo slug.
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      record.slug = await findUniqueProductSlug(name, id);
    } catch (slugError) {
      message("product-message", slugError.message);
      return;
    }

    result = id
      ? await db.from("products").update(record).eq("id", id)
      : await db.from("products").insert(record);

    if (!result.error) {
      saved = true;
      break;
    }

    if (!isProductSlugConflict(result.error)) {
      break;
    }
  }

  if (!saved) {
    message(
      "product-message",
      "Error al guardar: " +
        (result?.error?.message || "No se pudo generar un identificador único para el producto.")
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
    $("product-description").value = product.description || "";
    $("product-price").value = product.price ?? "";
    $("product-price-usd").value = product.price_usd ?? "";
    $("product-category").value = product.category_id || "";
    $("product-soldout").checked = !product.is_available;
    $("product-active").checked = product.is_active;

    clearImagePreview();

    if (product.image_path) {
      showImagePreview(publicImage(product.image_path));
    }

    $("product-form-title").textContent = "Editar producto";
    $("product-form").classList.remove("hidden");
  }

  if (deleteId && confirm("¿Eliminar este producto?")) {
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
      await db.storage
        .from(BUCKET)
        .remove([product.image_path]);
    }

    await loadProducts();
  }
});

// ---------- CARGAR PRODUCTOS ----------

async function loadProducts() {
  const { data, error } = await db
    .from("products")
    .select("*, categories(name)")
    .order("created_at", { ascending: false });

  if (error) {
    message("product-message", "Error al cargar productos: " + error.message);
    return;
  }

  products = data || [];
  renderProducts();
}

// ---------- OFERTAS ----------

async function loadOffers() {
  const { data, error } = await db
    .from("offers")
    .select("*, products(name)")
    .order("created_at", { ascending: false });

  if (error) {
    message("offer-message", "Error al cargar ofertas: " + error.message);
    return;
  }

  offers = data || [];
  renderOffers();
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
        <small>${escapeHTML(offer.products?.name || "Producto")}</small>
        <small>${Number(offer.discount_percent)}% de descuento</small>
        <small>
          ${offer.is_active ? "Activa" : "Inactiva"}
        </small>
      </div>
      <div class="item-actions">
        <button data-edit-offer="${offer.id}">Editar</button>
        <button class="danger"
          data-delete-offer="${offer.id}">Eliminar</button>
      </div>
    </div>
  `).join("");
}

function fillOfferProducts() {
  const select = $("offer-product");
  if (!select) return;

  select.innerHTML = products.map((product) => `
    <option value="${product.id}">
      ${escapeHTML(product.name)}
    </option>
  `).join("");
}

$("new-offer-button").addEventListener("click", () => {
  $("offer-form").reset();
  $("offer-id").value = "";
  $("offer-active").checked = true;

  fillOfferProducts();

  $("offer-form").classList.remove("hidden");
  message("offer-message", "");
});

$("cancel-offer").addEventListener("click", () => {
  $("offer-form").classList.add("hidden");
});

$("offer-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const id = $("offer-id").value;

  const record = {
    product_id: $("offer-product").value,
    title: $("offer-title").value.trim(),
    discount_percent: Number($("offer-discount").value),
    start_at: new Date($("offer-start").value).toISOString(),
    end_at: new Date($("offer-end").value).toISOString(),
    is_active: $("offer-active").checked
  };

  if (
    !record.product_id ||
    !record.title ||
    !Number.isFinite(record.discount_percent) ||
    record.discount_percent <= 0 ||
    record.discount_percent >= 100
  ) {
    message("offer-message", "Revisa los datos de la oferta.");
    return;
  }

  message("offer-message", "Guardando oferta...");

  const result = id
    ? await db.from("offers").update(record).eq("id", id)
    : await db.from("offers").insert(record);

  if (result.error) {
    message("offer-message", "Error al guardar: " + result.error.message);
    return;
  }

  $("offer-form").classList.add("hidden");
  await loadOffers();
  message("offer-message", "Oferta guardada correctamente.");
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
