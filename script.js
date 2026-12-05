/* ==========================================================================
   TEZKOR TAXI — Interaktiv Frontend Logika (script.js)
   - Navbar, smooth scroll, active spy, mobil menyu, til almashtirish
   - Buyurtma formasi, validatsiya, tarif tanlash, narx/masofa hisobi
   - Leaflet + OpenStreetMap xaritasi (API kalitisiz xavfsiz konfig va fallback)
   - Haydovchi va Biznes formalari, FAQ accordion, Modallar, Toast, localStorage
   ========================================================================== */

"use strict";

/**
 * Tashqi API va backend integratsiyasi uchun xavfsiz konfiguratsiya.
 * Kalitlarni kod ichiga ochiq yozmang — kerak bo‘lsa muhit/konfiguratsiya orqali ulang.
 */
const TEZKOR_CONFIG = Object.freeze({
  appName: "TEZKOR TAXI",
  currency: "so‘m",
  defaultCenter: [41.311081, 69.240562], // Toshkent markazi
  defaultZoom: 12,
  routingApiKey: "", // Ixtiyoriy tashqi marshrut API kaliti (bo‘sh qoldirilgan)
  backendEndpoint: "" // Keyinchalik backend API URL manzili
});

const STORAGE_KEYS = {
  profile: "tezkor_taxi_profile_v1",
  selectedTariff: "tezkor_taxi_selected_tariff_v1",
  lang: "tezkor_taxi_lang_v1"
};

const TARIFF_DATA = {
  start: {
    id: "start",
    name: "TEZKOR Start",
    basePrice: 8000,
    perKm: 2200,
    eta: "4 daq",
    passengers: "1–4 kishi"
  },
  comfort: {
    id: "comfort",
    name: "TEZKOR Comfort",
    basePrice: 12000,
    perKm: 3000,
    eta: "5 daq",
    passengers: "1–4 kishi"
  },
  business: {
    id: "business",
    name: "TEZKOR Business",
    basePrice: 22000,
    perKm: 4800,
    eta: "6 daq",
    passengers: "1–3 kishi"
  },
  delivery: {
    id: "delivery",
    name: "TEZKOR Delivery",
    basePrice: 10000,
    perKm: 2500,
    eta: "5 daq",
    passengers: "20 kg gacha"
  }
};

const TRANSLATIONS = {
  uz: {
    nav_home: "Bosh sahifa",
    nav_order: "Taksi chaqirish",
    nav_tariffs: "Tariflar",
    nav_business: "Biznes uchun",
    nav_drivers: "Haydovchilar uchun",
    nav_help: "Yordam",
    nav_auth: "Kirish / Profil",
    hero_title: "Manzilingizga tez va qulay yetib boring",
    hero_subtitle:
      "Bir necha soniyada avtomobil chaqiring, marshrutni xaritada kuzating, o‘zingizga mos tarifni tanlang va shahar bo‘ylab ishonchli harakatlaning.",
    cta_order: "Taksi chaqirish",
    cta_driver: "Haydovchi bo‘lish",
    order_title: "Taksi buyurtma qilish",
    tariffs_title: "Taksi tariflari",
    business_title: "Biznes uchun",
    drivers_title: "TEZKOR TAXI haydovchisi bo‘ling",
    help_title: "Ko‘p beriladigan savollar (FAQ)"
  },
  ru: {
    nav_home: "Главная",
    nav_order: "Вызвать такси",
    nav_tariffs: "Тарифы",
    nav_business: "Для бизнеса",
    nav_drivers: "Водителям",
    nav_help: "Помощь",
    nav_auth: "Войти / Профиль",
    hero_title: "Доезжайте до места назначения быстро и с комфортом",
    hero_subtitle:
      "Вызывайте авто за секунды, следите за маршрутом на карте, выбирайте подходящий тариф и передвигайтесь по городу уверенно.",
    cta_order: "Вызвать такси",
    cta_driver: "Стать водителем",
    order_title: "Заказ такси",
    tariffs_title: "Тарифы такси",
    business_title: "Для бизнеса",
    drivers_title: "Станьте водителем TEZKOR TAXI",
    help_title: "Частые вопросы (FAQ)"
  },
  en: {
    nav_home: "Home",
    nav_order: "Order Taxi",
    nav_tariffs: "Tariffs",
    nav_business: "For Business",
    nav_drivers: "For Drivers",
    nav_help: "Help",
    nav_auth: "Sign In / Profile",
    hero_title: "Reach your destination fast and comfortably",
    hero_subtitle:
      "Request a ride in seconds, track your route on the map, pick your preferred tariff, and travel around the city with confidence.",
    cta_order: "Order Taxi",
    cta_driver: "Become a Driver",
    order_title: "Book a Ride",
    tariffs_title: "Taxi Tariffs",
    business_title: "For Business",
    drivers_title: "Drive with TEZKOR TAXI",
    help_title: "Frequently Asked Questions (FAQ)"
  }
};

/* ==========================================================================
   Ilova holati (State)
   ========================================================================== */
const state = {
  selectedTariffId: localStorage.getItem(STORAGE_KEYS.selectedTariff) || "start",
  timingMode: "now", // "now" | "later"
  pinMode: "pickup", // "pickup" | "dropoff"
  pickupCoords: [41.311081, 69.240562],
  dropoffCoords: [41.256041, 69.281022],
  estimatedDistanceKm: 8.4,
  estimatedDurationMin: 18,
  pendingOrder: null,
  profile: loadProfileFromStorage()
};

let mainMap = null;
let heroMap = null;
let pickupMarker = null;
let dropoffMarker = null;
let routePolyline = null;

/* ==========================================================================
   Yordamchi funksiyalar
   ========================================================================== */
function formatSum(amount) {
  const rounded = Math.round(Number(amount) || 0);
  return `${rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ${TEZKOR_CONFIG.currency}`;
}

function calculateTariffPrice(tariffId, distanceKm) {
  const tariff = TARIFF_DATA[tariffId] || TARIFF_DATA.start;
  const dist = Math.max(1, Number(distanceKm) || 5);
  const raw = tariff.basePrice + dist * tariff.perKm;
  // 1 000 so‘mga yaxlitlash
  return Math.round(raw / 1000) * 1000;
}

function haversineDistanceKm(coordA, coordB) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(coordB[0] - coordA[0]);
  const dLon = toRad(coordB[1] - coordA[1]);
  const lat1 = toRad(coordA[0]);
  const lat2 = toRad(coordB[0]);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  // Shahar yo‘llari koeffitsiyenti (~1.25x)
  return Math.max(1.5, Number((R * c * 1.25).toFixed(1)));
}

function showToast(message, type = "info") {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast-item ${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(14px)";
    toast.style.transition = "all 0.22s ease";
    setTimeout(() => toast.remove(), 240);
  }, 3400);
}

function setFieldError(inputId, errorId, message) {
  const input = document.getElementById(inputId);
  const errorEl = document.getElementById(errorId);
  if (input) {
    if (message) input.classList.add("invalid");
    else input.classList.remove("invalid");
  }
  if (errorEl) {
    errorEl.textContent = message || "";
  }
}

function isValidPhone(phone) {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 9;
}

/* ==========================================================================
   localStorage — Profil va Safarlar tarixi
   ========================================================================== */
function getDefaultProfile() {
  return {
    loggedIn: true,
    name: "Azizbek Karimov",
    phone: "+998 90 123 45 67",
    favoriteTariff: "TEZKOR Start",
    savedAddresses: [
      "Amir Temur shoh ko‘chasi, 108",
      "Toshkent xalqaro aeroporti",
      "Magic City bog‘i"
    ],
    trips: [
      {
        id: "TX-1042",
        route: "Amir Temur ko‘chasi → Tashkent City Mall",
        tariff: "TEZKOR Comfort",
        price: 29000,
        date: "Bugun, 10:20"
      }
    ]
  };
}

function loadProfileFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.profile);
    if (!raw) return getDefaultProfile();
    const parsed = JSON.parse(raw);
    return { ...getDefaultProfile(), ...parsed };
  } catch (err) {
    return getDefaultProfile();
  }
}

function saveProfileToStorage() {
  try {
    localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(state.profile));
  } catch (err) {
    showToast("Brauzer xotirasiga saqlashda xatolik yuz berdi.", "error");
  }
}

/* ==========================================================================
   Navbar, Tilni almashtirish va Scroll effektlari
   ========================================================================== */
function initNavbarAndNavigation() {
  const header = document.querySelector(".site-header");
  const hamburger = document.getElementById("hamburgerBtn");
  const nav = document.getElementById("mainNav");
  const navLinks = document.querySelectorAll(".nav-link");
  const backToTop = document.getElementById("backToTopBtn");

  // Hamburger menyu
  if (hamburger && nav) {
    hamburger.addEventListener("click", () => {
      const isOpen = nav.classList.toggle("open");
      hamburger.classList.toggle("open", isOpen);
      hamburger.setAttribute("aria-expanded", String(isOpen));
    });

    navLinks.forEach((link) => {
      link.addEventListener("click", () => {
        nav.classList.remove("open");
        hamburger.classList.remove("open");
        hamburger.setAttribute("aria-expanded", "false");
      });
    });

    document.addEventListener("click", (e) => {
      if (!nav.contains(e.target) && !hamburger.contains(e.target) && nav.classList.contains("open")) {
        nav.classList.remove("open");
        hamburger.classList.remove("open");
        hamburger.setAttribute("aria-expanded", "false");
      }
    });
  }

  // Scroll holati, Back-to-top va Active bo‘limni aniqlash
  const sections = document.querySelectorAll("main section[id]");
  const onScroll = () => {
    const scrollY = window.scrollY;

    if (header) {
      header.classList.toggle("scrolled", scrollY > 12);
    }

    if (backToTop) {
      backToTop.classList.toggle("visible", scrollY > 420);
    }

    let currentSectionId = "hero";
    sections.forEach((sec) => {
      const top = sec.offsetTop - 130;
      const height = sec.offsetHeight;
      if (scrollY >= top && scrollY < top + height) {
        currentSectionId = sec.id;
      }
    });

    navLinks.forEach((link) => {
      const href = link.getAttribute("href");
      link.classList.toggle("active", href === `#${currentSectionId}`);
    });
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  if (backToTop) {
    backToTop.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  // Tilni almashtirish
  const savedLang = localStorage.getItem(STORAGE_KEYS.lang) || "uz";
  applyLanguage(savedLang);

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const lang = btn.dataset.lang;
      applyLanguage(lang);
      localStorage.setItem(STORAGE_KEYS.lang, lang);
      showToast(`Til o‘zgartirildi: ${btn.textContent}`);
    });
  });
}

function applyLanguage(lang) {
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.uz;
  document.querySelectorAll(".lang-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.lang === lang);
  });

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (dict[key]) {
      el.textContent = dict[key];
    }
  });
}

/* ==========================================================================
   Xarita (Leaflet + OpenStreetMap hamda fallback)
   ========================================================================== */
function initMaps() {
  if (typeof window.L === "undefined") {
    renderFallbackMapNotice("heroMiniMap", "Shahar xaritasi: A va B nuqtalar faol");
    renderFallbackMapNotice("mainBookingMap", "Xarita kutubxonasi yuklanmadi — koordinatalar bo‘yicha marshrut hisoblanmoqda.");
    return;
  }

  try {
    // Hero kichik xaritasi
    heroMap = L.map("heroMiniMap", {
      center: state.pickupCoords,
      zoom: 12,
      zoomControl: false,
      attributionControl: false,
      dragging: false,
      scrollWheelZoom: false
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18
    }).addTo(heroMap);
    L.circleMarker(state.pickupCoords, { radius: 6, color: "#111315", fillColor: "#ffc800", fillOpacity: 1 }).addTo(heroMap);

    // Asosiy buyurtma xaritasi
    mainMap = L.map("mainBookingMap", {
      center: state.pickupCoords,
      zoom: TEZKOR_CONFIG.defaultZoom
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap"
    }).addTo(mainMap);

    pickupMarker = L.marker(state.pickupCoords, { draggable: true })
      .addTo(mainMap)
      .bindPopup("A: Olib ketish nuqtasi");

    dropoffMarker = L.marker(state.dropoffCoords, { draggable: true })
      .addTo(mainMap)
      .bindPopup("B: Borish nuqtasi");

    routePolyline = L.polyline([state.pickupCoords, state.dropoffCoords], {
      color: "#111315",
      weight: 4,
      dashArray: "8, 6"
    }).addTo(mainMap);

    // Xaritani bosish orqali A yoki B nuqtani belgilash
    mainMap.on("click", (e) => {
      const coords = [Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))];
      if (state.pinMode === "pickup") {
        state.pickupCoords = coords;
        pickupMarker.setLatLng(coords);
        const pickupInput = document.getElementById("pickupInput");
        if (pickupInput && !pickupInput.value.trim()) {
          pickupInput.value = `Nuqta A (${coords[0]}, ${coords[1]})`;
        }
        setFieldError("pickupInput", "pickupError", "");
        showToast("A (olib ketish) nuqtasi xaritada belgilandi.");
      } else {
        state.dropoffCoords = coords;
        dropoffMarker.setLatLng(coords);
        const dropoffInput = document.getElementById("dropoffInput");
        if (dropoffInput && !dropoffInput.value.trim()) {
          dropoffInput.value = `Nuqta B (${coords[0]}, ${coords[1]})`;
        }
        setFieldError("dropoffInput", "dropoffError", "");
        showToast("B (borish) nuqtasi xaritada belgilandi.");
      }
      recalculateRouteFromCoords();
    });

    pickupMarker.on("dragend", () => {
      const pos = pickupMarker.getLatLng();
      state.pickupCoords = [pos.lat, pos.lng];
      recalculateRouteFromCoords();
    });

    dropoffMarker.on("dragend", () => {
      const pos = dropoffMarker.getLatLng();
      state.dropoffCoords = [pos.lat, pos.lng];
      recalculateRouteFromCoords();
    });

    // Pin rejimini almashtirish tugmalari
    const pinPickupBtn = document.getElementById("pinPickupModeBtn");
    const pinDropoffBtn = document.getElementById("pinDropoffModeBtn");

    pinPickupBtn?.addEventListener("click", () => {
      state.pinMode = "pickup";
      pinPickupBtn.classList.add("active");
      pinDropoffBtn?.classList.remove("active");
    });

    pinDropoffBtn?.addEventListener("click", () => {
      state.pinMode = "dropoff";
      pinDropoffBtn.classList.add("active");
      pinPickupBtn?.classList.remove("active");
    });
  } catch (err) {
    renderFallbackMapNotice("mainBookingMap", "Demo xarita rejimi faol — manzillar bo‘yicha masofa hisoblanmoqda.");
  }
}

function renderFallbackMapNotice(elementId, text) {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.innerHTML = `<div style="height:100%;display:grid;place-items:center;padding:16px;text-align:center;color:#4b5563;font-size:0.9rem;">${text}</div>`;
}

function recalculateRouteFromCoords() {
  const dist = haversineDistanceKm(state.pickupCoords, state.dropoffCoords);
  state.estimatedDistanceKm = dist;
  state.estimatedDurationMin = Math.max(5, Math.round(dist * 2.2));

  if (routePolyline) {
    routePolyline.setLatLngs([state.pickupCoords, state.dropoffCoords]);
  }
  if (mainMap && pickupMarker && dropoffMarker) {
    const bounds = L.latLngBounds([state.pickupCoords, state.dropoffCoords]);
    mainMap.fitBounds(bounds, { padding: [40, 40] });
  }

  updateSummaryAndTariffPrices();
}

/* ==========================================================================
   Tariflar va Narx hisoblash
   ========================================================================== */
function selectTariff(tariffId) {
  if (!TARIFF_DATA[tariffId]) return;
  state.selectedTariffId = tariffId;
  localStorage.setItem(STORAGE_KEYS.selectedTariff, tariffId);

  document.querySelectorAll(".tariff-card").forEach((card) => {
    const isSelected = card.dataset.tariff === tariffId;
    card.classList.toggle("selected", isSelected);
    const btn = card.querySelector("[data-select-tariff]");
    if (btn) {
      btn.classList.toggle("selected", isSelected);
      btn.textContent = isSelected ? "Tanlangan" : "Tarifni tanlash";
    }
  });

  updateSummaryAndTariffPrices();
  showToast(`${TARIFF_DATA[tariffId].name} tarifi tanlandi.`);
}

function updateSummaryAndTariffPrices() {
  const activeTariff = TARIFF_DATA[state.selectedTariffId] || TARIFF_DATA.start;
  const activePrice = calculateTariffPrice(activeTariff.id, state.estimatedDistanceKm);

  const nameEl = document.getElementById("summaryTariffName");
  const distEl = document.getElementById("summaryDistance");
  const durEl = document.getElementById("summaryDuration");
  const priceEl = document.getElementById("summaryPrice");

  if (nameEl) nameEl.textContent = activeTariff.name;
  if (distEl) distEl.textContent = `${state.estimatedDistanceKm} km · ~${state.estimatedDurationMin} daq`;
  if (durEl) durEl.textContent = "Tayyor";
  if (priceEl) priceEl.textContent = formatSum(activePrice);

  // Har bir tarif kartochkasidagi taxminiy narxni yangilash
  Object.keys(TARIFF_DATA).forEach((key) => {
    const display = document.querySelector(`[data-price-display="${key}"]`);
    if (display) {
      display.textContent = formatSum(calculateTariffPrice(key, state.estimatedDistanceKm));
    }
  });
}

function initTariffs() {
  document.querySelectorAll("[data-select-tariff]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-select-tariff");
      selectTariff(id);
      document.getElementById("order-section")?.scrollIntoView({ behavior: "smooth" });
    });
  });

  selectTariff(state.selectedTariffId);
}

/* ==========================================================================
   Buyurtma formasi va Tasdiqlash modali
   ========================================================================== */
function initOrderForm() {
  const form = document.getElementById("rideOrderForm");
  const pickupInput = document.getElementById("pickupInput");
  const dropoffInput = document.getElementById("dropoffInput");
  const swapBtn = document.getElementById("swapAddressesBtn");
  const locBtn = document.getElementById("useCurrentLocationBtn");
  const nowBtn = document.getElementById("timingNowBtn");
  const laterBtn = document.getElementById("timingLaterBtn");
  const schedWrapper = document.getElementById("scheduledTimeWrapper");
  const schedInput = document.getElementById("scheduledTimeInput");
  const finalizeBtn = document.getElementById("finalizeOrderBtn");

  // Manzillarni almashtirish
  swapBtn?.addEventListener("click", () => {
    const tempVal = pickupInput.value;
    pickupInput.value = dropoffInput.value;
    dropoffInput.value = tempVal;

    const tempCoord = state.pickupCoords;
    state.pickupCoords = state.dropoffCoords;
    state.dropoffCoords = tempCoord;

    if (pickupMarker && dropoffMarker) {
      pickupMarker.setLatLng(state.pickupCoords);
      dropoffMarker.setLatLng(state.dropoffCoords);
    }
    recalculateRouteFromCoords();
    showToast("A va B manzillari almashtirildi.");
  });

  // Geolokatsiya (foydalanuvchi ruxsati bilan yoki demo koordinata bilan)
  locBtn?.addEventListener("click", () => {
    if (!navigator.geolocation) {
      pickupInput.value = "Markaziy maydon (Demo geolokatsiya)";
      showToast("Geolokatsiya mavjud emas, demo manzil qo‘yildi.");
      return;
    }

    showToast("Joylashuv aniqlanmoqda...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = [Number(pos.coords.latitude.toFixed(6)), Number(pos.coords.longitude.toFixed(6))];
        state.pickupCoords = coords;
        pickupInput.value = `Joriy joylashuv (${coords[0]}, ${coords[1]})`;
        if (pickupMarker) pickupMarker.setLatLng(coords);
        recalculateRouteFromCoords();
        setFieldError("pickupInput", "pickupError", "");
        showToast("Joriy joylashuv belgilandi.", "success");
      },
      () => {
        pickupInput.value = "Amir Temur shoh ko‘chasi, 108";
        setFieldError("pickupInput", "pickupError", "");
        showToast("Ruxsat berilmadi — standart manzil qo‘yildi.");
      }
    );
  });

  // Hozir / Keyinroq
  nowBtn?.addEventListener("click", () => {
    state.timingMode = "now";
    nowBtn.classList.add("active");
    laterBtn?.classList.remove("active");
    schedWrapper?.classList.add("hidden");
    setFieldError("scheduledTimeInput", "scheduledTimeError", "");
  });

  laterBtn?.addEventListener("click", () => {
    state.timingMode = "later";
    laterBtn.classList.add("active");
    nowBtn?.classList.remove("active");
    schedWrapper?.classList.remove("hidden");
  });

  // Manzil o‘zgarganda masofani yangilash
  [pickupInput, dropoffInput].forEach((input) => {
    input?.addEventListener("input", () => {
      if (pickupInput.value.trim()) setFieldError("pickupInput", "pickupError", "");
      if (dropoffInput.value.trim()) setFieldError("dropoffInput", "dropoffError", "");
      if (pickupInput.value.trim() && dropoffInput.value.trim()) {
        const hashLen = Math.abs(pickupInput.value.trim().length - dropoffInput.value.trim().length) + 4.5;
        state.estimatedDistanceKm = Number(Math.min(28, hashLen).toFixed(1));
        state.estimatedDurationMin = Math.max(6, Math.round(state.estimatedDistanceKm * 2.1));
        updateSummaryAndTariffPrices();
      }
    });
  });

  // Formani yuborish va validatsiya
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    let valid = true;

    const pickup = pickupInput.value.trim();
    const dropoff = dropoffInput.value.trim();
    const passengers = document.getElementById("passengersSelect").value;
    const notes = document.getElementById("rideNotesInput").value.trim();
    const tariff = TARIFF_DATA[state.selectedTariffId] || TARIFF_DATA.start;
    const price = calculateTariffPrice(tariff.id, state.estimatedDistanceKm);

    if (!pickup) {
      setFieldError("pickupInput", "pickupError", "Iltimos, olib ketish manzilini kiriting.");
      valid = false;
    } else {
      setFieldError("pickupInput", "pickupError", "");
    }

    if (!dropoff) {
      setFieldError("dropoffInput", "dropoffError", "Iltimos, borish manzilini kiriting.");
      valid = false;
    } else {
      setFieldError("dropoffInput", "dropoffError", "");
    }

    let timeLabel = "Hozir (eng yaqin haydovchi)";
    if (state.timingMode === "later") {
      if (!schedInput.value) {
        setFieldError("scheduledTimeInput", "scheduledTimeError", "Safar sanasi va vaqtini tanlang.");
        valid = false;
      } else {
        setFieldError("scheduledTimeInput", "scheduledTimeError", "");
        timeLabel = schedInput.value.replace("T", " ");
      }
    }

    if (!valid) {
      showToast("Iltimos, majburiy maydonlarni to‘ldiring.", "error");
      return;
    }

    state.pendingOrder = {
      id: `TX-${Math.floor(1000 + Math.random() * 9000)}`,
      pickup,
      dropoff,
      passengers,
      notes,
      timeLabel,
      tariffName: tariff.name,
      distanceKm: state.estimatedDistanceKm,
      durationMin: state.estimatedDurationMin,
      price,
      date: "Hozirgina"
    };

    openConfirmOrderModal(state.pendingOrder);
  });

  // Tasdiqlash modalidagi yakuniy tugma
  finalizeBtn?.addEventListener("click", () => {
    if (!state.pendingOrder) return;

    const submitBtn = document.getElementById("submitOrderBtn");
    const loader = submitBtn?.querySelector(".btn-loader");
    const btnText = submitBtn?.querySelector(".btn-text");

    closeModal("confirmOrderModal");
    if (loader) loader.classList.remove("hidden");
    if (btnText) btnText.textContent = "Haydovchi qidirilmoqda...";
    if (submitBtn) submitBtn.disabled = true;

    setTimeout(() => {
      const order = state.pendingOrder;
      state.profile.trips.unshift({
        id: order.id,
        route: `${order.pickup} → ${order.dropoff}`,
        tariff: order.tariffName,
        price: order.price,
        date: order.date
      });
      saveProfileToStorage();
      renderProfileUI();

      if (loader) loader.classList.add("hidden");
      if (btnText) btnText.textContent = "Buyurtma berish";
      if (submitBtn) submitBtn.disabled = false;

      showToast(
        `Buyurtma #${order.id} tasdiqlandi! ${order.tariffName} avtomobili yo‘lga chiqdi.`,
        "success"
      );
      state.pendingOrder = null;
    }, 750);
  });
}

function openConfirmOrderModal(order) {
  const body = document.getElementById("confirmModalBody");
  if (!body) return;

  body.innerHTML = `
    <div class="confirm-summary-list">
      <div class="confirm-summary-row"><span>Qayerdan:</span><strong>${escapeHtml(order.pickup)}</strong></div>
      <div class="confirm-summary-row"><span>Qayerga:</span><strong>${escapeHtml(order.dropoff)}</strong></div>
      <div class="confirm-summary-row"><span>Tarif:</span><strong>${escapeHtml(order.tariffName)}</strong></div>
      <div class="confirm-summary-row"><span>Safar vaqti:</span><strong>${escapeHtml(order.timeLabel)}</strong></div>
      <div class="confirm-summary-row"><span>Yo‘lovchilar:</span><strong>${escapeHtml(order.passengers)}</strong></div>
      <div class="confirm-summary-row"><span>Masofa / Vaqt:</span><strong>${order.distanceKm} km · ~${order.durationMin} daq</strong></div>
      <div class="confirm-summary-row"><span>Taxminiy narx:</span><strong>${formatSum(order.price)}</strong></div>
      ${order.notes ? `<div class="confirm-summary-row"><span>Izoh:</span><strong>${escapeHtml(order.notes)}</strong></div>` : ""}
    </div>
  `;
  openModal("confirmOrderModal");
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ==========================================================================
   Haydovchilar va Biznes formalari
   ========================================================================== */
function initDriverAndBusinessForms() {
  const focusDriverBtn = document.getElementById("focusDriverFormBtn");
  focusDriverBtn?.addEventListener("click", () => {
    document.getElementById("driverFullName")?.focus();
  });

  // Haydovchi ro‘yxatdan o‘tish formasi
  const driverForm = document.getElementById("driverRegisterForm");
  driverForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    let ok = true;

    const fullName = document.getElementById("driverFullName").value.trim();
    const phone = document.getElementById("driverPhone").value.trim();
    const brand = document.getElementById("carBrand").value.trim();
    const model = document.getElementById("carModel").value.trim();
    const year = Number(document.getElementById("carYear").value);
    const plate = document.getElementById("carPlate").value.trim();

    setFieldError("driverFullName", "driverFullNameError", fullName.length < 3 ? "Ism va familiyani kiriting." : "");
    if (fullName.length < 3) ok = false;

    setFieldError("driverPhone", "driverPhoneError", !isValidPhone(phone) ? "To‘g‘ri telefon raqamini kiriting." : "");
    if (!isValidPhone(phone)) ok = false;

    setFieldError("carBrand", "carBrandError", !brand ? "Avtomobil markasini kiriting." : "");
    if (!brand) ok = false;

    setFieldError("carModel", "carModelError", !model ? "Avtomobil modelini kiriting." : "");
    if (!model) ok = false;

    setFieldError("carYear", "carYearError", !year || year < 2005 || year > 2026 ? "2005–2026 oralig‘idagi yilni kiriting." : "");
    if (!year || year < 2005 || year > 2026) ok = false;

    setFieldError("carPlate", "carPlateError", plate.length < 5 ? "Davlat raqamini kiriting." : "");
    if (plate.length < 5) ok = false;

    const successBanner = document.getElementById("driverSuccessMsg");
    if (!ok) {
      showToast("Haydovchi formasida xatolik bor. Maydonlarni tekshiring.", "error");
      return;
    }

    if (successBanner) {
      successBanner.textContent = `Tabriklaymiz, ${fullName}! ${brand} ${model} (${plate}) uchun arizangiz qabul qilindi.`;
      successBanner.classList.remove("hidden");
    }
    driverForm.reset();
    showToast("Haydovchi arizasi muvaffaqiyatli yuborildi!", "success");
  });

  // Biznes bilan bog‘lanish formasi
  const bizForm = document.getElementById("businessContactForm");
  bizForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    let ok = true;

    const company = document.getElementById("companyNameInput").value.trim();
    const contactName = document.getElementById("bizContactNameInput").value.trim();
    const phone = document.getElementById("bizPhoneInput").value.trim();
    const email = document.getElementById("bizEmailInput").value.trim();

    setFieldError("companyNameInput", "companyNameError", !company ? "Kompaniya nomini kiriting." : "");
    if (!company) ok = false;

    setFieldError("bizContactNameInput", "bizContactNameError", !contactName ? "Mas’ul shaxs ismini kiriting." : "");
    if (!contactName) ok = false;

    setFieldError("bizPhoneInput", "bizPhoneError", !isValidPhone(phone) ? "Telefon raqamini kiriting." : "");
    if (!isValidPhone(phone)) ok = false;

    const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    setFieldError("bizEmailInput", "bizEmailError", !emailValid ? "To‘g‘ri email manzilini kiriting." : "");
    if (!emailValid) ok = false;

    const successBanner = document.getElementById("businessSuccessMsg");
    if (!ok) {
      showToast("Biznes so‘rovi formasini tekshiring.", "error");
      return;
    }

    if (successBanner) {
      successBanner.textContent = `Rahmat! "${company}" uchun korporativ so‘rov yuborildi. Menejerimiz tez orada bog‘lanadi.`;
      successBanner.classList.remove("hidden");
    }
    bizForm.reset();
    showToast("Biznes so‘rovi yuborildi!", "success");
  });
}

/* ==========================================================================
   FAQ Accordion
   ========================================================================== */
function initFaqAccordion() {
  document.querySelectorAll(".faq-question").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = btn.closest(".faq-item");
      if (!item) return;
      const isOpen = item.classList.toggle("open");
      btn.setAttribute("aria-expanded", String(isOpen));
    });
  });
}

/* ==========================================================================
   Foydalanuvchi profili va Modallar
   ========================================================================== */
function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.remove("hidden");
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) modal.classList.add("hidden");
}

function initModalsAndProfile() {
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeModal(btn.getAttribute("data-close-modal"));
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) {
        backdrop.classList.add("hidden");
      }
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach((m) => {
        m.classList.add("hidden");
      });
    }
  });

  document.getElementById("openAuthProfileBtn")?.addEventListener("click", () => {
    renderProfileUI();
    openModal("profileModal");
  });

  document.getElementById("authLoginForm")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const nameVal = document.getElementById("authNameInput").value.trim();
    const phoneVal = document.getElementById("authPhoneInput").value.trim();

    setFieldError("authNameInput", "authNameError", !nameVal ? "Ismingizni kiriting." : "");
    setFieldError("authPhoneInput", "authPhoneError", !isValidPhone(phoneVal) ? "Telefon raqamini kiriting." : "");

    if (!nameVal || !isValidPhone(phoneVal)) return;

    state.profile.loggedIn = true;
    state.profile.name = nameVal;
    state.profile.phone = phoneVal;
    saveProfileToStorage();
    renderProfileUI();
    showToast(`Xush kelibsiz, ${nameVal}!`, "success");
  });

  document.getElementById("logoutProfileBtn")?.addEventListener("click", () => {
    state.profile.loggedIn = false;
    saveProfileToStorage();
    renderProfileUI();
    showToast("Siz profildan chiqdingiz.");
  });

  document.getElementById("saveProfileSettingsBtn")?.addEventListener("click", () => {
    const favTariff = document.getElementById("favoriteTariffSelect").value;
    const editedName = document.getElementById("profileEditNameInput").value.trim();
    if (editedName) {
      state.profile.name = editedName;
    }
    state.profile.favoriteTariff = favTariff;
    saveProfileToStorage();
    renderProfileUI();
    showToast("Profil sozlamalari saqlandi.", "success");
  });

  document.getElementById("addSavedAddressBtn")?.addEventListener("click", () => {
    const input = document.getElementById("newSavedAddressInput");
    const addr = input.value.trim();
    if (!addr) return;
    state.profile.savedAddresses.push(addr);
    input.value = "";
    saveProfileToStorage();
    renderProfileUI();
    showToast("Yangi manzil saqlandi.", "success");
  });

  document.getElementById("openPrivacyBtn")?.addEventListener("click", () => {
    document.getElementById("legalModalTitle").textContent = "Maxfiylik siyosati";
    document.getElementById("legalModalBody").innerHTML = `
      <p>TEZKOR TAXI foydalanuvchilarning shaxsiy ma’lumotlari va manzil tarixini himoya qiladi. Ushbu demo versiyada profil va safarlar ma’lumotlari faqat brauzeringizdagi <strong>localStorage</strong> xotirasida saqlanadi.</p>
    `;
    openModal("legalModal");
  });

  document.getElementById("openTermsBtn")?.addEventListener("click", () => {
    document.getElementById("legalModalTitle").textContent = "Foydalanish shartlari";
    document.getElementById("legalModalBody").innerHTML = `
      <p>Platformadan foydalanishda safar manzillari va buyurtma vaqtini to‘g‘ri ko‘rsatish so‘raladi. Ko‘rsatilgan tarif narxlari demo hisob-kitob asosida taqdim etiladi.</p>
    `;
    openModal("legalModal");
  });

  renderProfileUI();
}

function renderProfileUI() {
  const authView = document.getElementById("authView");
  const dashView = document.getElementById("profileDashboardView");
  const navLabel = document.getElementById("authNavLabel");

  if (state.profile.loggedIn) {
    authView?.classList.add("hidden");
    dashView?.classList.remove("hidden");
    if (navLabel) navLabel.textContent = state.profile.name.split(" ")[0];

    document.getElementById("profileDisplayName").textContent = state.profile.name;
    document.getElementById("profileDisplayPhone").textContent = state.profile.phone;
    document.getElementById("profileEditNameInput").value = state.profile.name;
    document.getElementById("favoriteTariffSelect").value = state.profile.favoriteTariff || "TEZKOR Start";

    const addrList = document.getElementById("savedAddressesList");
    if (addrList) {
      addrList.innerHTML = state.profile.savedAddresses
        .map(
          (addr, idx) => `
          <li>
            <span>${escapeHtml(addr)}</span>
            <button type="button" class="link-btn" data-remove-addr="${idx}" title="O‘chirish">✕</button>
          </li>`
        )
        .join("");

      addrList.querySelectorAll("[data-remove-addr]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const i = Number(btn.getAttribute("data-remove-addr"));
          state.profile.savedAddresses.splice(i, 1);
          saveProfileToStorage();
          renderProfileUI();
        });
      });
    }

    const tripsEl = document.getElementById("tripHistoryList");
    if (tripsEl) {
      if (!state.profile.trips.length) {
        tripsEl.innerHTML = `<p class="form-subtitle">Hozircha safarlar tarixi bo‘sh.</p>`;
      } else {
        tripsEl.innerHTML = state.profile.trips
          .map(
            (t) => `
            <div class="trip-history-item">
              <div>
                <strong>#${escapeHtml(t.id)} · ${escapeHtml(t.tariff)}</strong>
                <div>${escapeHtml(t.route)}</div>
              </div>
              <div style="text-align:right;white-space:nowrap;">
                <strong>${formatSum(t.price)}</strong>
                <div>${escapeHtml(t.date)}</div>
              </div>
            </div>`
          )
          .join("");
      }
    }
  } else {
    authView?.classList.remove("hidden");
    dashView?.classList.add("hidden");
    if (navLabel) navLabel.textContent = "Kirish / Profil";
  }
}

/* ==========================================================================
   Scroll animatsiyalari (IntersectionObserver) va Boshlang‘ich ishga tushirish
   ========================================================================== */
function initScrollReveal() {
  const els = document.querySelectorAll(".reveal");
  if (!("IntersectionObserver" in window)) {
    els.forEach((el) => el.classList.add("visible"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );

  els.forEach((el) => observer.observe(el));
}

document.addEventListener("DOMContentLoaded", () => {
  const yearEl = document.getElementById("currentYear");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  initNavbarAndNavigation();
  initMaps();
  initTariffs();
  initOrderForm();
  initDriverAndBusinessForms();
  initFaqAccordion();
  initModalsAndProfile();
  initScrollReveal();
  updateSummaryAndTariffPrices();
});