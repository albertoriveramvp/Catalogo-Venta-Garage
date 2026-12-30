(() => {
  const CATALOG_URL = "./images/Catalogo_venta_garage_2.csv";
  const CATEGORY_ORDER = ["Dormitorio", "Cocina", "Estudio", "Sala/Comedor", "Exteriores"];
  const currency = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
  });

  const elements = {
    status: document.querySelector("#catalogStatus"),
    statusDot: document.querySelector(".status-dot"),
    count: document.querySelector("#resultsCount"),
    heroCount: document.querySelector("#heroCount"),
    search: document.querySelector("#searchInput"),
    sort: document.querySelector("#sortSelect"),
    minPrice: document.querySelector("#minPrice"),
    maxPrice: document.querySelector("#maxPrice"),
    minPriceSlider: document.querySelector("#minPriceSlider"),
    maxPriceSlider: document.querySelector("#maxPriceSlider"),
    minPriceLabel: document.querySelector("#minPriceLabel"),
    maxPriceLabel: document.querySelector("#maxPriceLabel"),
    rangeProgress: document.querySelector("#rangeProgress"),
    priceRangeError: document.querySelector("#priceRangeError"),
    clearPrice: document.querySelector("#clearPrice"),
    categories: document.querySelector("#categoryList"),
    grid: document.querySelector("#productGrid"),
    empty: document.querySelector("#emptyState"),
    error: document.querySelector("#errorState"),
    errorMessage: document.querySelector("#errorMessage"),
    clear: document.querySelector("#clearFilters"),
    retry: document.querySelector("#retryLoad"),
    dialog: document.querySelector("#productDialog"),
    dialogContent: document.querySelector("#dialogContent"),
    dialogClose: document.querySelector("#dialogClose")
  };

  let products = [];
  let priceValues = [];
  let selectedCategory = "Todos";

  function normalize(value) {
    return String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("es");
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function imagePath(filename) {
    return `./images/${String(filename).split(/[\\/]/).map(encodeURIComponent).join("/")}`;
  }

  function isSold(product) {
    return normalize(product.available) === "no";
  }

  function formatPrice(value) {
    const amount = numericPrice(value);
    return amount === null ? "Precio por confirmar" : currency.format(amount);
  }

  function discountPercent(product) {
    const discount = numericPrice(product.discount);
    return discount !== null && discount > 0 && discount <= 100 ? discount : 0;
  }

  function discountedPrice(product) {
    const price = numericPrice(product.price);
    return price === null ? null : Math.round(price * (100 - discountPercent(product)) / 100);
  }

  function priceMarkup(product, variant) {
    const discount = discountPercent(product);
    const originalPrice = numericPrice(product.price);
    const salePrice = discountedPrice(product);
    const priceClass = variant === "dialog" ? "dialog-price" : "product-price";

    if (discount > 0 && originalPrice !== null) {
      return `
        <div class="price-stack price-stack--${variant}">
          <span class="price-promo">PROMOCIÓN · ${discount}% OFF</span>
          <span class="price-original">Antes: ${formatPrice(originalPrice)}</span>
          <span class="${priceClass}">${formatPrice(salePrice)}</span>
        </div>
      `;
    }

    return `<div class="price-stack price-stack--${variant}"><span class="${priceClass}">${formatPrice(product.price)}</span></div>`;
  }

  function numericPrice(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    const digits = String(value ?? "").replace(/[^\d-]/g, "");
    if (!digits || digits === "-") return null;
    const amount = Number(digits);
    return Number.isFinite(amount) ? amount : null;
  }

  function invalidPriceRange(minPrice, maxPrice) {
    return elements.minPrice.validity.badInput || elements.maxPrice.validity.badInput ||
      (minPrice !== null && minPrice < 0) || (maxPrice !== null && maxPrice < 0) ||
      (minPrice !== null && maxPrice !== null && minPrice > maxPrice);
  }

  function parseCsv(text) {
    const input = String(text).replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;

    for (let index = 0; index < input.length; index += 1) {
      const character = input[index];
      if (quoted) {
        if (character === '"') {
          if (input[index + 1] === '"') {
            field += '"';
            index += 1;
          } else {
            quoted = false;
          }
        } else {
          field += character;
        }
      } else if (character === '"' && field.length === 0) {
        quoted = true;
      } else if (character === ',') {
        row.push(field);
        field = "";
      } else if (character === '\n' || character === '\r') {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
        if (character === '\r' && input[index + 1] === '\n') index += 1;
      } else {
        field += character;
      }
    }

    if (quoted) {
      throw new Error("El archivo CSV contiene comillas sin cerrar.");
    }
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  function readRows(csvText) {
    const rows = parseCsv(csvText);
    const headers = rows[0] ?? [];
    if (!headers.length) {
      throw new Error("El archivo CSV esta vacio.");
    }
    const keyMap = new Map();
    headers.forEach((header, index) => keyMap.set(normalize(header), index));
    const field = (row, name) => row[keyMap.get(normalize(name))] ?? "";
    const parsed = rows.slice(1).map((row, index) => ({
      id: index,
      name: String(field(row, "Nombre")).trim(),
      description: String(field(row, "Descripcion")).trim(),
      filename: String(field(row, "Nombre Archivo")).trim(),
      state: String(field(row, "Estado")).trim(),
      price: field(row, "Precio"),
      discount: String(field(row, "Descuento")).trim(),
      category: String(field(row, "Categoria")).trim(),
      available: String(field(row, "Disponible")).trim()
    })).filter((product) => product.name);

    if (!parsed.length) {
      throw new Error("No encontramos filas de productos. Revisa los encabezados del CSV.");
    }
    return parsed;
  }

  function setStatus(message, state) {
    elements.status.textContent = message;
    elements.statusDot.classList.toggle("is-live", state === "live");
    elements.statusDot.classList.toggle("is-error", state === "error");
  }

  function setLoading() {
    elements.error.hidden = true;
    elements.empty.hidden = true;
    elements.grid.hidden = false;
    elements.grid.innerHTML = '<div class="loading-card"><span class="loader" aria-hidden="true"></span><p>Cargando productos desde CSV...</p></div>';
    elements.count.textContent = "Cargando productos...";
  }

  function showError(error) {
    elements.grid.hidden = true;
    elements.empty.hidden = true;
    elements.error.hidden = false;
    elements.errorMessage.textContent = error.message || "Ocurrio un error inesperado al leer el archivo.";
    elements.count.textContent = "Catalogo no disponible";
    elements.heroCount.textContent = "--";
    setStatus("No se pudo cargar el CSV", "error");
  }

  function categoryCounts() {
    const counts = new Map();
    for (const product of products.filter((item) => !isSold(item))) {
      counts.set(product.category || "Sin categoria", (counts.get(product.category || "Sin categoria") ?? 0) + 1);
    }
    return counts;
  }

  function renderCategories() {
    const counts = categoryCounts();
    const availableCount = [...counts.values()].reduce((total, count) => total + count, 0);
    const categories = [...CATEGORY_ORDER.filter((category) => counts.has(category)),
      ...[...counts.keys()].filter((category) => category !== "Sin categoria" && !CATEGORY_ORDER.includes(category)).sort()];
    const filters = [["Todos", availableCount], ...categories.map((category) => [category, counts.get(category)])];
    elements.categories.innerHTML = filters.map(([category, count]) => `
      <button class="category-chip" type="button" data-category="${escapeHtml(category)}"
        aria-pressed="${selectedCategory === category}">
        ${escapeHtml(category)}
        <span class="category-count">${count}</span>
      </button>
    `).join("");
  }

  function filteredProducts() {
    const query = normalize(elements.search.value.trim());
    const minPrice = numericPrice(elements.minPrice.value);
    const maxPrice = numericPrice(elements.maxPrice.value);
    const invalidRange = invalidPriceRange(minPrice, maxPrice);
    elements.priceRangeError.hidden = !invalidRange;
    elements.minPrice.setAttribute("aria-invalid", String(invalidRange));
    elements.maxPrice.setAttribute("aria-invalid", String(invalidRange));
    elements.clearPrice.hidden = minPrice === null && maxPrice === null;

    if (invalidRange) return [];

    const filtered = products.filter((product) => {
      if (isSold(product)) return false;
      const inCategory = selectedCategory === "Todos" || product.category === selectedCategory;
      const price = discountedPrice(product);
      const inPriceRange = (minPrice === null && maxPrice === null) ||
        (price !== null && (minPrice === null || price >= minPrice) && (maxPrice === null || price <= maxPrice));
      const searchable = normalize([
        product.name, product.description, product.state, product.category
      ].join(" "));
      return inCategory && inPriceRange && (!query || searchable.includes(query));
    });
    const sort = elements.sort.value;
    if (sort === "price-asc" || sort === "price-desc") {
      filtered.sort((a, b) => {
        const priceA = discountedPrice(a) ?? 0;
        const priceB = discountedPrice(b) ?? 0;
        return sort === "price-asc" ? priceA - priceB : priceB - priceA;
      });
    } else if (sort === "name") {
      filtered.sort((a, b) => a.name.localeCompare(b.name, "es"));
    } else {
      filtered.sort((a, b) => a.id - b.id);
    }
    return filtered;
  }

  function updatePriceSliderDisplay(minIndex, maxIndex) {
    const lastIndex = Math.max(priceValues.length - 1, 0);
    const denominator = Math.max(lastIndex, 1);
    const safeMinIndex = Math.max(0, Math.min(minIndex, lastIndex));
    const safeMaxIndex = Math.max(safeMinIndex, Math.min(maxIndex, lastIndex));

    elements.minPriceSlider.max = String(lastIndex);
    elements.maxPriceSlider.max = String(lastIndex);
    elements.minPriceSlider.value = String(safeMinIndex);
    elements.maxPriceSlider.value = String(safeMaxIndex);
    elements.minPriceSlider.disabled = priceValues.length < 2;
    elements.maxPriceSlider.disabled = priceValues.length < 2;

    const minPrice = numericPrice(elements.minPrice.value);
    const maxPrice = numericPrice(elements.maxPrice.value);
    const displayedMinPrice = minPrice === null
      ? (priceValues.length ? priceValues[0] : null)
      : minPrice;
    const displayedMaxPrice = maxPrice === null
      ? (priceValues.length ? priceValues[lastIndex] : null)
      : maxPrice;
    elements.minPriceLabel.textContent = displayedMinPrice === null ? "Sin minimo" : formatPrice(displayedMinPrice);
    elements.maxPriceLabel.textContent = displayedMaxPrice === null ? "Sin maximo" : formatPrice(displayedMaxPrice);
    elements.minPriceSlider.setAttribute("aria-valuetext", elements.minPriceLabel.textContent);
    elements.maxPriceSlider.setAttribute("aria-valuetext", elements.maxPriceLabel.textContent);

    const left = safeMinIndex / denominator * 100;
    const right = safeMaxIndex / denominator * 100;
    elements.rangeProgress.style.left = `${left}%`;
    elements.rangeProgress.style.width = `${right - left}%`;
  }

  function sliderIndexForMin(value) {
    const index = priceValues.findIndex((price) => price >= value);
    return index < 0 ? priceValues.length - 1 : index;
  }

  function sliderIndexForMax(value) {
    for (let index = priceValues.length - 1; index >= 0; index--) {
      if (priceValues[index] <= value) return index;
    }
    return 0;
  }

  function syncPriceSliderFromInputs() {
    const lastIndex = Math.max(priceValues.length - 1, 0);
    const minPrice = numericPrice(elements.minPrice.value);
    const maxPrice = numericPrice(elements.maxPrice.value);
    if (invalidPriceRange(minPrice, maxPrice)) return;

    const minIndex = minPrice === null ? 0 : sliderIndexForMin(minPrice);
    let maxIndex = maxPrice === null ? lastIndex : sliderIndexForMax(maxPrice);
    if (minIndex > maxIndex) maxIndex = minIndex;
    updatePriceSliderDisplay(minIndex, maxIndex);
  }

  function updateInputsFromSliders(changedSlider) {
    const minIndex = Number(elements.minPriceSlider.value);
    const maxIndex = Number(elements.maxPriceSlider.value);
    const safeMinIndex = changedSlider === "min" ? Math.min(minIndex, maxIndex) : minIndex;
    const safeMaxIndex = changedSlider === "max" ? Math.max(maxIndex, minIndex) : maxIndex;

    elements.minPrice.value = safeMinIndex === 0 ? "" : String(priceValues[safeMinIndex]);
    elements.maxPrice.value = safeMaxIndex === priceValues.length - 1 ? "" : String(priceValues[safeMaxIndex]);
    updatePriceSliderDisplay(safeMinIndex, safeMaxIndex);
    renderProducts();
  }

  function openDetails(product) {
    const sold = isSold(product);
    const image = product.filename
      ? `<div class="dialog-image-wrap${sold ? " is-sold" : ""}"><img class="dialog-image" src="${imagePath(product.filename)}" alt="${escapeHtml(product.name)}">${sold ? '<span class="sold-banner">VENDIDO</span>' : ""}</div>`
      : `<div class="dialog-image-wrap${sold ? " is-sold" : ""}">${sold ? '<span class="sold-banner">VENDIDO</span>' : ""}</div>`;
    const description = product.description || "Sin descripcion adicional.";
    const discount = discountPercent(product);
    const salePrice = discountedPrice(product);
    const whatsappMessage = [
      "Hola, estoy interesado en este producto:",
      `Producto: ${product.name}`,
      `Precio${discount ? " promocional" : ""}: ${formatPrice(salePrice)}`,
      ...(discount ? [`Precio original: ${formatPrice(product.price)}`, `Descuento: ${discount}%`] : []),
      `Descripcion: ${description}`
    ].join("\n");
    const whatsappUrl = `https://wa.me/573143826784?text=${encodeURIComponent(whatsappMessage)}`;
    elements.dialogContent.innerHTML = `
      ${image}
      <div class="dialog-details">
        <p class="dialog-category">${escapeHtml(product.category || "Articulo")}</p>
        <h2 id="dialogTitle">${escapeHtml(product.name)}</h2>
        ${priceMarkup(product, "dialog")}
        <p class="detail-label">Descripcion</p>
        <p class="dialog-description">${escapeHtml(description)}</p>
        <p class="detail-label">Estado</p>
        <p class="dialog-state">${escapeHtml(product.state || "Estado por confirmar")}</p>
        ${sold
          ? '<button class="whatsapp-button is-disabled" type="button" disabled>Contactar por WhatsApp</button>'
          : `<a class="whatsapp-button" href="${whatsappUrl}" target="_blank" rel="noopener noreferrer">Contactar por WhatsApp</a>`}
      </div>
    `;
    elements.dialog.showModal();
  }

  function renderProducts() {
    const filtered = filteredProducts();
    elements.grid.hidden = filtered.length === 0;
    elements.empty.hidden = filtered.length !== 0;
    elements.error.hidden = true;
    elements.count.textContent = `${filtered.length} ${filtered.length === 1 ? "producto" : "productos"}`;

    elements.grid.innerHTML = filtered.map((product) => `
      <article class="product-card${isSold(product) ? " is-sold" : ""}">
        <div class="product-image-wrap">
          ${product.filename
            ? `<img class="product-image" src="${imagePath(product.filename)}" alt="${escapeHtml(product.name)}" loading="lazy" decoding="async">`
            : '<div class="image-placeholder" aria-hidden="true"></div>'}
          <span class="category-tag">${escapeHtml(product.category || "Sin categoria")}</span>
        </div>
        <div class="product-content">
          <h3 class="product-title">${escapeHtml(product.name)}</h3>
          <p class="product-description">${escapeHtml(product.description || "Consulta los detalles del producto.")}</p>
          <div class="product-meta">
            <span class="product-state" title="${escapeHtml(product.state || "Estado por confirmar")}">${escapeHtml(product.state || "Estado por confirmar")}</span>
            ${priceMarkup(product, "card")}
          </div>
          <button class="details-button" type="button" data-product-id="${product.id}">
            Ver detalles <span aria-hidden="true">↗</span>
          </button>
        </div>
      </article>
    `).join("");
  }

  function render() {
    renderCategories();
    renderProducts();
  }

  function clearPriceRange() {
    elements.minPrice.value = "";
    elements.maxPrice.value = "";
    updatePriceSliderDisplay(0, Math.max(priceValues.length - 1, 0));
  }

  async function loadCatalogCsv(csvText) {
    setLoading();
    try {
      products = readRows(csvText);
      priceValues = [...new Set(products.map((product) => discountedPrice(product))
        .filter((price) => price !== null))].sort((a, b) => a - b);
      selectedCategory = "Todos";
      elements.search.value = "";
      elements.sort.value = "sheet";
      clearPriceRange();
      const availableCount = products.filter((product) => !isSold(product)).length;
      elements.heroCount.textContent = String(availableCount).padStart(2, "0");
      setStatus("Catalogo cargado desde CSV", "live");
      render();
      return true;
    } catch (error) {
      showError(error);
      return false;
    }
  }

  async function loadDefaultCatalog() {
    setLoading();
    try {
      const response = await fetch(`${CATALOG_URL}?updated=${Date.now()}`, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`No se pudo descargar el CSV (${response.status}).`);
      }
      await loadCatalogCsv(await response.text());
    } catch (error) {
      showError(error);
    }
  }

  elements.search.addEventListener("input", renderProducts);
  elements.sort.addEventListener("change", renderProducts);
  elements.minPrice.addEventListener("input", () => {
    syncPriceSliderFromInputs();
    renderProducts();
  });
  elements.maxPrice.addEventListener("input", () => {
    syncPriceSliderFromInputs();
    renderProducts();
  });
  elements.minPriceSlider.addEventListener("input", () => updateInputsFromSliders("min"));
  elements.maxPriceSlider.addEventListener("input", () => updateInputsFromSliders("max"));
  elements.clearPrice.addEventListener("click", () => {
    clearPriceRange();
    renderProducts();
  });
  elements.categories.addEventListener("click", (event) => {
    const button = event.target.closest("[data-category]");
    if (!button) return;
    selectedCategory = button.dataset.category;
    render();
  });
  elements.grid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-product-id]");
    if (!button) return;
    const product = products.find((item) => item.id === Number(button.dataset.productId));
    if (product) openDetails(product);
  });
  elements.dialogClose.addEventListener("click", () => elements.dialog.close());
  elements.dialog.addEventListener("click", (event) => {
    if (event.target === elements.dialog) elements.dialog.close();
  });
  elements.clear.addEventListener("click", () => {
    selectedCategory = "Todos";
    elements.search.value = "";
    clearPriceRange();
    render();
  });
  elements.retry.addEventListener("click", loadDefaultCatalog);
  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
      event.preventDefault();
      elements.search.focus();
    }
  });

  loadDefaultCatalog();
})();
