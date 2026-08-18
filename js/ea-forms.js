/* Shared EA form modal + address lookup (Nominatim/OpenStreetMap). */
(function () {
    "use strict";

    const addressCache = new Map();
    const addressSearchUrl = window.EA_ADDRESS_SEARCH_URL || "https://nominatim.openstreetmap.org/search";
    let activeResolve = null;
    let addressTimer = null;
    let addressAbort = null;

    function languageCode() {
        return window.currentLanguage === "hr" ? "hr" :
            window.currentLanguage === "en" ? "en" : "de";
    }

    function closeEaForm(result = null) {
        const modal = document.getElementById("eaFormModal");
        if (modal) modal.style.display = "none";
        if (addressTimer) clearTimeout(addressTimer);
        addressTimer = null;
        if (addressAbort) addressAbort.abort();
        addressAbort = null;

        const resolve = activeResolve;
        activeResolve = null;
        if (resolve) resolve(result);
    }

    function makeField(field) {
        const wrap = document.createElement("label");
        wrap.className = "ea-form-field";

        const label = document.createElement("span");
        label.className = "ea-form-label";
        label.textContent = `${field.label || field.name}${field.required ? " *" : ""}`;
        wrap.appendChild(label);

        let input;
        if (field.type === "select") {
            input = document.createElement("select");
            (field.options || []).forEach(optionData => {
                const option = document.createElement("option");
                if (typeof optionData === "object") {
                    option.value = optionData.value ?? "";
                    option.textContent = optionData.label ?? option.value;
                } else {
                    option.value = optionData;
                    option.textContent = optionData;
                }
                if (String(option.value) === String(field.value ?? "")) option.selected = true;
                input.appendChild(option);
            });
        } else {
            input = document.createElement("input");
            input.type = field.type === "address" ? "text" : (field.type || "text");
            input.value = field.value ?? "";
            if (field.placeholder) input.placeholder = field.placeholder;
            if (field.autocomplete) input.autocomplete = field.autocomplete;
            if (field.maxLength) input.maxLength = field.maxLength;
        }

        input.className = "ea-form-input";
        input.name = field.name;
        input.dataset.eaField = field.name;
        input.required = field.required === true;
        input.readOnly = field.readOnly === true;
        if (field.pattern) input.pattern = field.pattern;
        wrap.appendChild(input);

        if (field.hint) {
            const hint = document.createElement("small");
            hint.className = "ea-form-hint";
            hint.textContent = field.hint;
            wrap.appendChild(hint);
        }

        if (field.type === "address") {
            input.dataset.addressJson = field.address ? JSON.stringify(field.address) : "";
            const results = document.createElement("div");
            results.className = "ea-address-results";
            results.hidden = true;
            wrap.appendChild(results);

            const attribution = document.createElement("small");
            attribution.className = "ea-form-attribution";
            attribution.textContent = "OpenStreetMap · Nominatim";
            wrap.appendChild(attribution);

            installAddressSearch(input, results);
        }

        return { wrap, input };
    }

    function addressDisplay(properties = {}) {
        const street = [properties.street, properties.housenumber].filter(Boolean).join(" ").trim();
        const city = properties.city || properties.locality || properties.district || properties.county || "";
        const cityLine = [properties.postcode, city].filter(Boolean).join(" ").trim();
        const fallbackName = properties.name || "";
        const parts = [street || fallbackName, cityLine, properties.country].filter(Boolean);
        return [...new Set(parts)].join(", ");
    }

    function structuredAddress(properties = {}, display = "") {
        return {
            street: properties.street || "",
            houseNumber: properties.housenumber || "",
            postalCode: properties.postcode || "",
            city: properties.city || properties.locality || properties.district || properties.county || "",
            state: properties.state || "",
            country: properties.country || "",
            countryCode: properties.countrycode || "",
            display: display || addressDisplay(properties)
        };
    }

    async function searchAddresses(query) {
        const key = `${languageCode()}|${query.trim().toLowerCase()}`;
        if (addressCache.has(key)) return addressCache.get(key);

        if (addressAbort) addressAbort.abort();
        addressAbort = new AbortController();

        const url = new URL(addressSearchUrl);
        url.searchParams.set("q", query.trim());
        url.searchParams.set("format", "jsonv2");
        url.searchParams.set("addressdetails", "1");
        url.searchParams.set("limit", "5");
        url.searchParams.set("accept-language", languageCode());

        const response = await fetch(url.toString(), {
            signal: addressAbort.signal,
            headers: { "Accept": "application/json" }
        });
        if (!response.ok) throw new Error(`Nominatim ${response.status}`);

        const data = await response.json();
        const matches = (Array.isArray(data) ? data : []).map(item => {
            const a = item?.address || {};
            const properties = {
                street: a.road || a.pedestrian || a.footway || a.cycleway || "",
                housenumber: a.house_number || "",
                postcode: a.postcode || "",
                city: a.city || a.town || a.village || a.municipality || "",
                locality: a.locality || "",
                district: a.city_district || a.suburb || "",
                county: a.county || "",
                state: a.state || "",
                country: a.country || "",
                countrycode: a.country_code || "",
                name: item?.name || ""
            };
            const display = item?.display_name || addressDisplay(properties);
            return {
                display,
                name: item?.name || "",
                address: structuredAddress(properties, display)
            };
        }).filter(item => item.display);

        addressCache.set(key, matches);
        return matches;
    }

    function installAddressSearch(input, results) {
        input.addEventListener("input", () => {
            input.dataset.addressJson = "";
            results.hidden = true;
            results.innerHTML = "";

            if (addressTimer) clearTimeout(addressTimer);
            const query = input.value.trim();
            if (query.length < 3) return;

            addressTimer = setTimeout(async () => {
                try {
                    const matches = await searchAddresses(query);
                    results.innerHTML = "";

                    matches.forEach(match => {
                        const button = document.createElement("button");
                        button.type = "button";
                        button.className = "ea-address-result";

                        const main = document.createElement("strong");
                        main.textContent = match.display;
                        button.appendChild(main);

                        if (match.name && !match.display.startsWith(match.name)) {
                            const sub = document.createElement("span");
                            sub.textContent = match.name;
                            button.appendChild(sub);
                        }

                        button.addEventListener("click", () => {
                            input.value = match.display;
                            input.dataset.addressJson = JSON.stringify(match.address);
                            results.hidden = true;
                            results.innerHTML = "";
                        });

                        results.appendChild(button);
                    });

                    results.hidden = matches.length === 0;
                } catch (error) {
                    if (error?.name !== "AbortError") {
                        console.warn("Address search unavailable; manual entry remains available.", error);
                    }
                }
            }, 500);
        });
    }

    function collectValues(form, fields) {
        const values = {};
        for (const field of fields) {
            const input = form.querySelector(`[data-ea-field="${CSS.escape(field.name)}"]`);
            if (!input) continue;
            const value = String(input.value ?? "").trim();
            if (field.required && !value) {
                input.focus();
                input.reportValidity?.();
                return null;
            }
            values[field.name] = value;
            if (field.type === "address") {
                let address = null;
                try {
                    address = input.dataset.addressJson ? JSON.parse(input.dataset.addressJson) : null;
                } catch (_) {
                    address = null;
                }
                values[`${field.name}Address`] = address || {
                    street: "",
                    houseNumber: "",
                    postalCode: "",
                    city: "",
                    state: "",
                    country: "",
                    countryCode: "",
                    display: value
                };
            }
        }
        return values;
    }

    window.openEaForm = function openEaForm(config = {}) {
        const modal = document.getElementById("eaFormModal");
        const title = document.getElementById("eaFormTitle");
        const subtitle = document.getElementById("eaFormSubtitle");
        const form = document.getElementById("eaFormBody");
        const saveButton = document.getElementById("eaFormSaveButton");
        const closeButton = document.getElementById("eaFormCloseButton");
        const xButton = document.getElementById("eaFormXButton");
        if (!modal || !title || !subtitle || !form || !saveButton || !closeButton || !xButton) {
            return Promise.resolve(null);
        }

        if (activeResolve) closeEaForm(null);

        title.textContent = config.title || "";
        subtitle.textContent = config.subtitle || "";
        subtitle.style.display = subtitle.textContent ? "block" : "none";
        saveButton.textContent = config.saveText || "SAVE";
        closeButton.textContent = config.cancelText || "CLOSE";
        form.innerHTML = "";

        const fields = config.fields || [];
        fields.forEach(field => form.appendChild(makeField(field).wrap));

        modal.style.display = "flex";
        const first = form.querySelector("input:not([readonly]), select:not([disabled])");
        setTimeout(() => first?.focus(), 0);

        return new Promise(resolve => {
            activeResolve = resolve;

            const cancel = () => closeEaForm(null);
            closeButton.onclick = cancel;
            xButton.onclick = cancel;

            saveButton.onclick = async () => {
                if (!form.reportValidity()) return;
                const values = collectValues(form, fields);
                if (!values) return;

                saveButton.disabled = true;
                try {
                    if (typeof config.validate === "function") {
                        const validation = await config.validate(values);
                        if (validation !== true) {
                            if (typeof validation === "string" && validation) alert(validation);
                            return;
                        }
                    }
                    closeEaForm(values);
                } finally {
                    saveButton.disabled = false;
                }
            };
        });
    };

    window.closeEaForm = closeEaForm;
})();
