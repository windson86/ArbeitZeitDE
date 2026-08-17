async function openSetup() {
    document.getElementById("setupModal").style.display = "flex";
    await loadSetupRoles();
}

async function loadSetupRoles() {
    const roleSelect = document.getElementById("setupRoleSelect");

    roleSelect.innerHTML =
        `<option value="">${setupText("setupChooseRole", "Odaberi ulogu")}</option>`;

    try {
        const response = await fetch(
            `${FIREBASE_URL}/roles/roles.json`
        );

        if (!response.ok) {
            throw new Error("Roles could not be loaded.");
        }

        const data = await response.json();

        Object.keys(data || {}).forEach(roleName => {
            const option = document.createElement("option");

            option.value = roleName;
            option.textContent = roleName.toUpperCase();

            roleSelect.appendChild(option);
        });

        document.getElementById("setupPermissionList").innerHTML =
            `<div class="setup-empty">${setupText(
                "setupChooseRoleInfo",
                "Odaberi ulogu za uređivanje dozvola."
            )}</div>`;

    } catch (error) {
        console.error(
            "Greška pri učitavanju rola za SETUP:",
            error
        );

        roleSelect.innerHTML =
            `<option value="">${setupText(
                "setupLoadError",
                "Greška pri učitavanju"
            )}</option>`;
    }
}


async function loadSetupPermissions() {
    const permissionList =
        document.getElementById("setupPermissionList");

    const role =
        document.getElementById("setupRoleSelect").value;

    if (!role) {
        permissionList.innerHTML =
            `<div class="setup-empty">${setupText(
                "setupChooseRoleInfo",
                "Odaberi ulogu za uređivanje dozvola."
            )}</div>`;

        return;
    }

    permissionList.innerHTML =
        `<div class="setup-empty">${setupText(
            "setupLoading",
            "Učitavam dozvole..."
        )}</div>`;

    try {
        const response = await fetch(
            `${FIREBASE_URL}/permissions/${role}.json`
        );

        if (!response.ok) {
            throw new Error(
                "Permissions could not be loaded."
            );
        }

        const permissions = await response.json() || {};

        permissionList.innerHTML = "";

        /*
         * Ovdje namjerno definiramo permissions koje
         * želimo prikazivati u SETUP-u.
         *
         * PROJECTS je sada službeno dio sustava.
         */
        const availablePermissions = [
            {
                key: "userManagement",
                icon: "👥",
                label: setupText(
                    "userManagementButton",
                    "USERS"
                )
            },
            {
                key: "positionManagement",
                icon: "🏢",
                label: setupText(
                    "positionManagementButton",
                    "POSITIONS"
                )
            },
            {
                key: "projectManagement",
                icon: "📁",
                label: setupText(
                    "projectManagementButton",
                    "PROJECTS"
                )
            },
            {
                key: "setup",
                icon: "⚙️",
                label: setupText(
                    "setupButton",
                    "SETUP"
                )
            }
        ];

        availablePermissions.forEach(permission => {
            const row = document.createElement("label");

            row.className = "setup-permission-row";

            const text = document.createElement("span");
            text.className = "setup-permission-name";

            text.textContent =
                `${permission.icon} ${removePermissionIcon(
                    permission.label
                )}`;

            const toggle =
                document.createElement("span");

            toggle.className = "setup-switch";

            const checkbox =
                document.createElement("input");

            checkbox.type = "checkbox";
            checkbox.dataset.permission =
                permission.key;

            checkbox.checked =
                permissions[permission.key] === true;

            const slider =
                document.createElement("span");

            slider.className = "setup-slider";

            toggle.appendChild(checkbox);
            toggle.appendChild(slider);

            row.appendChild(text);
            row.appendChild(toggle);

            permissionList.appendChild(row);
        });

    } catch (error) {
        console.error(
            "Greška pri učitavanju permissionsa:",
            error
        );

        permissionList.innerHTML =
            `<div class="setup-empty">${setupText(
                "setupPermissionError",
                "Greška pri učitavanju dozvola."
            )}</div>`;
    }
}


async function saveSetupPermissions() {
    const role =
        document.getElementById("setupRoleSelect").value;

    if (!role) {
        alert(
            setupText(
                "setupChooseRoleAlert",
                "Prvo odaberi ulogu."
            )
        );

        return;
    }

    const checkboxes =
        document.querySelectorAll(
            "#setupPermissionList input[type='checkbox']"
        );

    const permissions = {};

    checkboxes.forEach(checkbox => {
        permissions[checkbox.dataset.permission] =
            checkbox.checked;
    });

    try {
        const response = await fetch(
            `${FIREBASE_URL}/permissions/${role}.json`,
            {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(permissions)
            }
        );

        if (!response.ok) {
            throw new Error(
                "Permissions could not be saved."
            );
        }

        /*
         * Ako uređujemo vlastitu rolu,
         * odmah osvježi admin gumbe.
         */
        if (
            role === window.currentUserRole &&
            typeof loadUserPermissions === "function"
        ) {
            await loadUserPermissions();
        }

        alert(
            setupText(
                "setupSaved",
                "Dozvole su spremljene."
            )
        );

    } catch (error) {
        console.error(
            "Greška pri spremanju permissionsa:",
            error
        );

        alert(
            setupText(
                "setupSaveError",
                "Greška pri spremanju dozvola."
            )
        );
    }
}


function closeSetup() {
    document.getElementById("setupModal").style.display = "none";
    if (typeof window.refreshMainAppState === "function") {
        void window.refreshMainAppState();
    }
}


/*
 * Koristi postojeći language sustav ako translation postoji.
 * Ako ne postoji, koristi fallback.
 */
function setupText(key, fallback) {
    if (typeof t === "function") {
        const translated = t(key);

        if (
            translated &&
            translated !== key
        ) {
            return translated;
        }
    }

    return fallback;
}


/*
 * USERS/POSITIONS/PROJECTS prijevod već sadrži emoji.
 * U SETUP-u emoji dodajemo sami.
 */
function removePermissionIcon(text) {
    return String(text || "")
        .replace(/^[^\p{L}\p{N}]+/u, "")
        .trim();
}