async function openSetup() {
    document.getElementById("setupModal").style.display = "flex";
    await loadSetupRoles();
}

async function loadSetupRoles() {

    const roleSelect = document.getElementById("setupRoleSelect");

    roleSelect.innerHTML =
        '<option value="">Odaberi ulogu</option>';

    try {

        const response = await fetch(
            `${FIREBASE_URL}/roles/roles.json`
        );

        if (!response.ok) {
            throw new Error("Nije moguće dohvatiti role.");
        }

        const data = await response.json();

        Object.entries(data || {}).forEach(([roleName, roleData]) => {

            const option = document.createElement("option");

            option.value = roleName;
            option.textContent = roleName;

            roleSelect.appendChild(option);
        });

    } catch (error) {

        console.error(
            "Greška pri učitavanju rola za SETUP:",
            error
        );

        roleSelect.innerHTML =
            '<option value="">Greška pri učitavanju</option>';
    }
}

async function loadSetupPermissions() {

    const permissionList =
        document.getElementById("setupPermissionList");

    permissionList.innerHTML = "Učitavam dozvole...";

    const role =
        document.getElementById("setupRoleSelect").value;

    if (!role) {
        permissionList.innerHTML = "";
        return;
    }

    try {

        const response = await fetch(
            `${FIREBASE_URL}/permissions/${role}.json`
        );

        if (!response.ok) {
            throw new Error("Nije moguće dohvatiti permissions.");
        }

        const permissions = await response.json();

        const adminButtons =
            document.querySelectorAll(
                ".admin[data-permission]"
            );

        adminButtons.forEach(button => {

            const row = document.createElement("div");

            row.style.display = "flex";
            row.style.justifyContent = "space-between";
            row.style.alignItems = "center";
            row.style.padding = "10px 0";
            row.style.borderBottom = "1px solid #ddd";

            const label = document.createElement("span");

            label.textContent =
                button.textContent.trim();

            const checkbox =
                document.createElement("input");

            checkbox.type = "checkbox";

            checkbox.dataset.permission =
                button.dataset.permission;

            checkbox.checked =
                permissions &&
                permissions[button.dataset.permission] === true;

            row.appendChild(label);
            row.appendChild(checkbox);

            permissionList.appendChild(row);

        });

    } catch (error) {

        console.error(
            "Greška pri učitavanju permissionsa:",
            error
        );

        permissionList.innerHTML =
            "Greška pri učitavanju dozvola.";
    }
}

async function saveSetupPermissions() {

    const role =
        document.getElementById("setupRoleSelect").value;

    if (!role) {
        alert("Prvo odaberite ulogu.");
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
                "Nije moguće spremiti permissions."
            );
        }

        alert("Dozvole su spremljene.");

    } catch (error) {

        console.error(
            "Greška pri spremanju permissionsa:",
            error
        );

        alert("Greška pri spremanju dozvola.");
    }
}

function closeSetup() {
    document.getElementById("setupModal").style.display = "none";
}
