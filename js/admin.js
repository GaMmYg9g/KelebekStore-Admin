"use strict";

// =====================================
// KELEBEKSTORE - PANEL ADMINISTRATIVO
// BUSCADOR GENERAL
// =====================================

const $ = (id) => document.getElementById(id);

let products = [];
let categories = [];
let offers = [];

const BUCKET = "product-images";

// La conexión db ya está creada en js/config.js.
// No volver a declararla aquí.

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

function normalizeSearch(value = "") {
  return String(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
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

// ---------- IDENTIFICADOR ÚNICO DE PRODUCTOS ----------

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
      throw new Error(
        "No se pudo comprobar el identificador del producto: " +
        error.message
      );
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

  return error.code === "23505" &&
    errorText.includes("products_slug_key");
}

// ---------- NAVEGACIÓN ----------

function activateTab(tabName) {
  const validTabs = ["products", "categories", "offers"];

  if (!validTabs.includes(tabName)) return;

  document.querySelectorAll("[data-tab]").forEach((button) => {
    button.classList.toggle(
      "active",
      button.dataset.tab === tabName
    );
  });

  validTabs.forEach((name) => {
    const section = $(`${name}-tab`);

    if (section) {
      section.classList.toggle("hidden", name !== tabName);
    }
  });
}

document.querySelectorAll("[data-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    activateTab(button.dataset.tab);
  });
});

// ---------- AUTENTICACIÓN ----------

async function verifyAdminSession() {
  const {
    data: { session },
    error: sessionError
  } = await db.auth.getSession();

  if (sessionError) {
    message("login-message", "No se pudo comprobar la sesión.");
    return;
  }

  if (!session) {
    showLogin();
    return;
  }

  const { data: isAdmin, error } = await db.rpc("is_admin");

  if (error || !isAdmin) {
    await db.auth.signOut();
    showLogin();

    message(
      "login-message",
      "Esta cuenta no tiene permisos de administrador."
    );

    return;
  }

  showAdmin(session);
}

function showLogin() {
  $("login-section")?.classList.remove("hidden");
  $("admin-section")?.classList.add("hidden");
}

async function showAdmin(session) {
  $("login-section")?.classList.add("hidden");
  $("admin-section")?.classList.remove("hidden");

  const userEmail = $("admin-email");

  if (userEmail) {
    userEmail.textContent = session.user.email || "";
  }

  await loadCategories();
  await loadProducts();
  await loadOffers();

  activateTab("products");
}

if ($("login-form")) {
  $("login-form").addEventListener("submit", async (event) => {
    event.preventDefault();

    const email = $("email").value.trim();
    const password = $("password").value;

    message("login-message", "Comprobando acceso...");

    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      message(
        "login-message",
        "No se pudo iniciar sesión: " + error.message
      );

      return;
    }

    const { data: isAdmin, error: adminError } =
      await db.rpc("is_admin");

    if (adminError || !isAdmin) {
      await db.auth.signOut();

      message(
        "login-message",
        "Esta cuenta no tiene permisos de administrador."
      );

      return;
    }

    message("login-message", "");
    await showAdmin(data.session);
  });
}

if ($("logout-button")) {
  $("logout-button").addEventListener("click", async () => {
    await db.auth.signOut();
    showLogin();
    $("login-form")?.reset();
    message("login-message", "Sesión cerrada.");
  });
}

// ---------- CATEGORÍAS ----------

async function loadCategories() {
  const { data, error } = await db
    .from("categories")
    .select("*")
    .order("name");

  if (error) {
    message(
      "category-message",
      "Error al cargar categorías: " + error.message
    );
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
  renderGlobalSearch();
}

function renderCategories() {
  const container = $("categories-list");

  if (!container) return;

  if (!categories.length) {
    container.textContent = "Todavía no hay categorías.";
    return;
  }

  container.innerHTML = categories.map((category) => `
    <div class="item-row">
      <div class="item-info">
        <strong>${escapeHTML(category.name)}</strong>
        <small>${category.is_active ? "Activa" : "Inactiva"}</small>
        ${category.description
          ? `<small>${escapeHTML(category.description)}</small>`
          : ""}
      </div>

      <div class="item-actions">
        <button data-edit-category="${category.id}">
          Editar
        </button>

        <button class="danger"
          data-delete-category="${category.id}">
          Eliminar
        </button>
      </div>
    </div>
  `).join("");
}

$("new-category-button")?.addEventListener("click", () => {
  $("category-form").reset();
  $("category-id").value = "";
  $("category-active").checked = true;
  $("category-form").classList.remove("hidden");
  message("category-message", "");
});

$("cancel-category")?.addEventListener("click", () => {
  $("category-form").classList.add("hidden");
});

$("category-form")?.addEventListener("submit", async (event) => {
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
  await loadProducts();

  message("category-message", "Categoría guardada.");
});

$("categories-list")?.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;

  const editId = button.dataset.editCategory;
  const deleteId = button.dataset.deleteCategory;

  if (editId) {
    const category = categories.find((item) => item.id === editId);
    if (!category) return;

    $("category-id").value = category.id;
    $("category-name").value = category.name;
    $("category-description").value = category.description || "";
    $("category-active").checked = category.is_active;

    $("category-form").classList.remove("hidden");
    message("category-message", "");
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

  if (!container) return;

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
          <button data-edit-product="${product.id}">
            Editar
          </button>

          <button class="danger"
            data-delete-product="${product.id}">
            Eliminar
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function openProductEditor(id) {
  const product = products.find((item) => item.id === id);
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

  message("product-message", "");

  activateTab("products");
  $("product-form").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

$("new-product-button")?.addEventListener("click", () => {
  $("product-form").reset();
  $("product-id").value = "";
  $("product-soldout").checked = false;
  $("product-active").checked = true;
  $("product-form-title").textContent = "Nuevo producto";

  clearImagePreview();

  $("product-form").classList.remove("hidden");
  message("product-message", "");
});

$("cancel-product")?.addEventListener("click", () => {
  $("product-form").classList.add("hidden");
  clearImagePreview();
});

$("product-form")?.addEventListener("submit", async (event) => {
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

    if (
      !allowedTypes.includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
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
        (result?.error?.message ||
          "No se pudo generar un identificador único para el producto.")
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

$("products-list")?.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;

  const editId = button.dataset.editProduct;
  const deleteId = button.dataset.deleteProduct;

  if (editId) {
    openProductEditor(editId);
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
    await loadOffers();
  }
});

// ---------- CARGAR PRODUCTOS ----------

async function loadProducts() {
  const { data, error } = await db
    .from("products")
    .select("*, categories(name)")
    .order("created_at", { ascending: false });

  if (error) {
    message(
      "product-message",
      "Error al cargar productos: " + error.message
    );
    return;
  }

  products = data || [];

  renderProducts();
  fillOfferProducts();
  renderGlobalSearch();
}

// ---------- OFERTAS ----------

async function loadOffers() {
  const { data, error } = await db
    .from("offers")
    .select("*, products(name)")
    .order("created_at", { ascending: false });

  if (error) {
    message(
      "offer-message",
      "Error al cargar ofertas: " + error.message
    );
    return;
  }

  offers = data || [];

  renderOffers();
  renderGlobalSearch();
}

function renderOffers() {
  const container = $("offers-list");

  if (!container) return;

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
        </small>

        <small>
          ${Number(offer.discount_percent)}% de descuento
        </small>

        <small>
          ${offer.is_active ? "Activa" : "Inactiva"}
        </small>
      </div>

      <div class="item-actions">
        <button data-edit-offer="${offer.id}">
          Editar
        </button>

        <button class="danger"
          data-delete-offer="${offer.id}">
          Eliminar
        </button>
      </div>
    </div>
  `).join("");
}

function fillOfferProducts() {
  const select = $("offer-product");
  if (!select) return;

  const previousValue = select.value;

  select.innerHTML = products.map((product) => `
    <option value="${product.id}">
      ${escapeHTML(product.name)}
    </option>
  `).join("");

  if (products.some((product) => product.id === previousValue)) {
    select.value = previousValue;
  }
}

$("new-offer-button")?.addEventListener("click", () => {
  $("offer-form").reset();
  $("offer-id").value = "";
  $("offer-active").checked = true;

  fillOfferProducts();

  $("offer-form").classList.remove("hidden");
  message("offer-message", "");
});

$("cancel-offer")?.addEventListener("click", () => {
  $("offer-form").classList.add("hidden");
});

$("offer-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const id = $("offer-id").value;

  const startValue = $("offer-start").value;
  const endValue = $("offer-end").value;

  if (!startValue || !endValue) {
    message("offer-message", "Introduce las fechas de la oferta.");
    return;
  }

  const startDate = new Date(startValue);
  const endDate = new Date(endValue);

  if (
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime()) ||
    endDate <= startDate
  ) {
    message(
      "offer-message",
      "La fecha de finalización debe ser posterior a la de inicio."
    );
    return;
  }

  const record = {
    product_id: $("offer-product").value,
    title: $("offer-title").value.trim(),
    discount_percent: Number($("offer-discount").value),
    start_at: startDate.toISOString(),
    end_at: endDate.toISOString(),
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
    message(
      "offer-message",
      "Error al guardar: " + result.error.message
    );
    return;
  }

  $("offer-form").classList.add("hidden");

  await loadOffers();

  message("offer-message", "Oferta guardada correctamente.");
});

function openOfferEditor(id) {
  const offer = offers.find((item) => item.id === id);
  if (!offer) return;

  fillOfferProducts();

  $("offer-id").value = offer.id;
  $("offer-product").value = offer.product_id;
  $("offer-title").value = offer.title;
  $("offer-discount").value = offer.discount_percent;
  $("offer-start").value = offer.start_at.slice(0, 16);
  $("offer-end").value = offer.end_at.slice(0, 16);
  $("offer-active").checked = offer.is_active;

  $("offer-form").classList.remove("hidden");

  message("offer-message", "");

  activateTab("offers");

  $("offer-form").scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

$("offers-list")?.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;

  const editId = button.dataset.editOffer;
  const deleteId = button.dataset.deleteOffer;

  if (editId) {
    openOfferEditor(editId);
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

// ---------- BUSCADOR GENERAL ----------

function renderGlobalSearch() {
  const input = $("global-search-input");
  const resultsContainer = $("global-search-results");

  if (!input || !resultsContainer) return;

  const query = normalizeSearch(input.value);

  if (!query) {
    resultsContainer.innerHTML = "";
    return;
  }

  const matchingProducts = products.filter((product) => {
    const category = categories.find(
      (item) => item.id === product.category_id
    );

    const searchable = [
      product.name,
      product.description,
      category?.name,
      category?.description,
      product.price,
      product.price_usd
    ].join(" ");

    return normalizeSearch(searchable).includes(query);
  });

  const matchingCategories = categories.filter((category) => {
    const searchable = [
      category.name,
      category.description
    ].join(" ");

    return normalizeSearch(searchable).includes(query);
  });

  const matchingOffers = offers.filter((offer) => {
    const searchable = [
      offer.title,
      offer.products?.name,
      offer.discount_percent
    ].join(" ");

    return normalizeSearch(searchable).includes(query);
  });

  const total =
    matchingProducts.length +
    matchingCategories.length +
    matchingOffers.length;

  if (!total) {
    resultsContainer.innerHTML = `
      <p class="search-empty">
        No se encontraron resultados para
        "<strong>${escapeHTML(input.value)}</strong>".
      </p>
    `;
    return;
  }

  let html = `
    <p>
      <strong>${total}</strong>
      resultado${total === 1 ? "" : "s"} encontrado${total === 1 ? "" : "s"}.
    </p>
  `;

  if (matchingProducts.length) {
    html += `
      <div class="search-result-group">
        <h4>Productos (${matchingProducts.length})</h4>

        ${matchingProducts.map((product) => `
          <div class="search-result">
            <div class="search-result-info">
              <strong>${escapeHTML(product.name)}</strong>
              <small>
                ${escapeHTML(
                  product.categories?.name ||
                  categories.find((item) => item.id === product.category_id)?.name ||
                  "Sin categoría"
                )}
                · ${escapeHTML(formatPrices(product))}
              </small>
            </div>

            <button
              type="button"
              data-search-type="product"
              data-search-id="${product.id}">
              Abrir
            </button>
          </div>
        `).join("")}
      </div>
    `;
  }

  if (matchingCategories.length) {
    html += `
      <div class="search-result-group">
        <h4>Categorías (${matchingCategories.length})</h4>

        ${matchingCategories.map((category) => `
          <div class="search-result">
            <div class="search-result-info">
              <strong>${escapeHTML(category.name)}</strong>
              <small>
                ${category.is_active ? "Activa" : "Inactiva"}
              </small>
            </div>

            <button
              type="button"
              data-search-type="category"
              data-search-id="${category.id}">
              Abrir
            </button>
          </div>
        `).join("")}
      </div>
    `;
  }

  if (matchingOffers.length) {
    html += `
      <div class="search-result-group">
        <h4>Ofertas (${matchingOffers.length})</h4>

        ${matchingOffers.map((offer) => `
          <div class="search-result">
            <div class="search-result-info">
              <strong>${escapeHTML(offer.title)}</strong>
              <small>
                ${escapeHTML(offer.products?.name || "Producto")}
                · ${Number(offer.discount_percent)}% de descuento
              </small>
            </div>

            <button
              type="button"
              data-search-type="offer"
              data-search-id="${offer.id}">
              Abrir
            </button>
          </div>
        `).join("")}
      </div>
    `;
  }

  resultsContainer.innerHTML = html;
}

if ($("global-search-input")) {
  $("global-search-input").addEventListener("input", () => {
    renderGlobalSearch();
  });
}

if ($("global-search-results")) {
  $("global-search-results").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-search-type]");
    if (!button) return;

    const type = button.dataset.searchType;
    const id = button.dataset.searchId;

    if (type === "product") {
      openProductEditor(id);
    }

    if (type === "category") {
      const category = categories.find((item) => item.id === id);
      if (!category) return;

      activateTab("categories");

      $("category-id").value = category.id;
      $("category-name").value = category.name;
      $("category-description").value = category.description || "";
      $("category-active").checked = category.is_active;

      $("category-form").classList.remove("hidden");

      $("category-form").scrollIntoView({
        behavior: "smooth",
        block: "start"
      });
    }

    if (type === "offer") {
      openOfferEditor(id);
    }
  });
}

// ---------- INICIO ----------

verifyAdminSession();