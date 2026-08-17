async function openUserManagement() {

    document.getElementById("userManagementModal").style.display = "flex";

    const userList = document.getElementById("userList");
    userList.innerHTML = "Učitavam korisnike...";

    try {
        const response = await fetch(
            `${FIREBASE_URL}/users.json`
        );

        if (!response.ok) {
            throw new Error("Nije moguće dohvatiti korisnike.");
        }

        const data = await response.json();

        userList.innerHTML = "";

        if (!data) {
            userList.textContent = "Nema korisnika.";
            return;
        }

        Object.entries(data).forEach(([uid, user]) => {

            const row = document.createElement("div");
            row.className = "user-list-row";

            const name = document.createElement("div");
            name.className = "user-list-name";

            name.textContent =
                user.displayName ||
                user.email ||
                uid;

            const editButton = document.createElement("button");
editButton.className = "user-edit-button";
editButton.textContent = "EDIT";

editButton.onclick = function() {
    openUserEdit(uid, user);
};

const actions = document.createElement("div");
actions.style.display = "flex";
actions.style.gap = "8px";
actions.style.alignItems = "center";

actions.appendChild(editButton);

const deleteSlot = document.createElement("div");
deleteSlot.style.width = "42px";
deleteSlot.style.minWidth = "42px";

if (
    window.currentUserRole === "programer" &&
    user.createdManually === true
) {
    const deleteButton = document.createElement("button");

    deleteButton.className = "user-delete-button";
    deleteButton.textContent = "×";

    deleteButton.onclick = function() {
        deleteManualUser(uid, user);
    };

    deleteSlot.appendChild(deleteButton);
}

actions.appendChild(deleteSlot);

row.appendChild(name);
row.appendChild(actions);

userList.appendChild(row);
        });

    } catch (error) {
        console.error("Greška pri učitavanju korisnika:", error);
        userList.textContent = "Greška pri učitavanju korisnika.";
    }
}

async function openUserEdit(uid, user) {

    window.userEditMode = "edit";
    window.editingUserId = uid;
    window.editingUser = user;

    const fields = document.getElementById("userEditFields");

    fields.innerHTML = "";

    for (const [key, value] of Object.entries(user)) {

        if (value === null || value === undefined) {
            continue;
        }

        if (key === "uid") {
            continue;
        }

        const row = document.createElement("div");
        row.className = "user-edit-row";

        const label = document.createElement("label");
        label.textContent = key + ":";

        let input;

        if (key === "role" || key === "position") {

            input = document.createElement("select");
            input.dataset.key = key;

            const url = key === "role"
                ? `${FIREBASE_URL}/roles/roles.json`
                : `${FIREBASE_URL}/positions.json`;

            const response = await fetch(url);

            if (!response.ok) {
                throw new Error(`Nije moguće dohvatiti ${key}.`);
            }

            const data = await response.json();

            Object.entries(data || {}).forEach(([optionKey, optionValue]) => {

                const option = document.createElement("option");

                if (key === "role") {
                    option.value = optionKey;
                    option.textContent = optionKey;
                } else {
                    option.value = optionValue;
                    option.textContent = optionValue;
                }

                if (option.value === String(value)) {
                    option.selected = true;
                }

                input.appendChild(option);
            });

        } else {

            input = document.createElement("input");
            input.type = "text";
            input.value = value;
            input.dataset.key = key;
        }

        row.appendChild(label);
        row.appendChild(input);

        fields.appendChild(row);
    }

    document.getElementById("userEditModal").style.display = "flex";
}

async function openNewUser() {

    window.userEditMode = "new";
    window.editingUserId = null;
    window.editingUser = null;

    const fields = document.getElementById("userEditFields");
    fields.innerHTML = "";

    try {

        const firstNameRow = document.createElement("div");
        firstNameRow.className = "user-edit-row";

        const firstNameLabel = document.createElement("label");
        firstNameLabel.textContent = "firstName *:";

        const firstNameInput = document.createElement("input");
        firstNameInput.type = "text";
        firstNameInput.dataset.key = "firstName";
        firstNameInput.required = true;

        firstNameRow.appendChild(firstNameLabel);
        firstNameRow.appendChild(firstNameInput);
        fields.appendChild(firstNameRow);

        const lastNameRow = document.createElement("div");
        lastNameRow.className = "user-edit-row";

        const lastNameLabel = document.createElement("label");
        lastNameLabel.textContent = "lastName *:";

        const lastNameInput = document.createElement("input");
        lastNameInput.type = "text";
        lastNameInput.dataset.key = "lastName";
        lastNameInput.required = true;

        lastNameRow.appendChild(lastNameLabel);
        lastNameRow.appendChild(lastNameInput);
        fields.appendChild(lastNameRow);

        const emailRow = document.createElement("div");
        emailRow.className = "user-edit-row";

        const emailLabel = document.createElement("label");
        emailLabel.textContent = "email *:";

        const emailInput = document.createElement("input");
        emailInput.type = "email";
        emailInput.dataset.key = "email";
        emailInput.required = true;

        emailRow.appendChild(emailLabel);
        emailRow.appendChild(emailInput);
        fields.appendChild(emailRow);

        const passwordRow = document.createElement("div");
        passwordRow.className = "user-edit-row";

        const passwordLabel = document.createElement("label");
        passwordLabel.textContent = "password *:";

        const passwordInput = document.createElement("input");
        passwordInput.type = "password";
        passwordInput.dataset.key = "password";
        passwordInput.required = true;
        passwordInput.minLength = 8;

        passwordRow.appendChild(passwordLabel);
        passwordRow.appendChild(passwordInput);
        fields.appendChild(passwordRow);

        const positionRow = document.createElement("div");
        positionRow.className = "user-edit-row";

        const positionLabel = document.createElement("label");
        positionLabel.textContent = "position *:";

        const positionSelect = document.createElement("select");
        positionSelect.dataset.key = "position";
        positionSelect.required = true;

        const emptyOption = document.createElement("option");
        emptyOption.value = "";
        emptyOption.textContent = "Odaberi poziciju";

        positionSelect.appendChild(emptyOption);

        const positionsResponse = await fetch(
            `${FIREBASE_URL}/positions.json`
        );

        if (!positionsResponse.ok) {
            throw new Error("Nije moguće dohvatiti pozicije.");
        }

        const positions = await positionsResponse.json();

        Object.entries(positions || {}).forEach(
            ([positionKey, positionValue]) => {

                const option = document.createElement("option");

                option.value =
                    typeof positionValue === "object"
                        ? positionValue.value
                        : positionValue;

                option.textContent = option.value;

                positionSelect.appendChild(option);
            }
        );

        positionRow.appendChild(positionLabel);
        positionRow.appendChild(positionSelect);
        fields.appendChild(positionRow);

        document.getElementById(
            "userEditModal"
        ).style.display = "flex";

    } catch (error) {

        console.error(
            "Greška pri otvaranju novog korisnika:",
            error
        );

        alert(error.message);
    }
}

async function loadRoles() {
    try {
        const response = await fetch(
            `${FIREBASE_URL}/roles/roles.json`
        );

        if (!response.ok) {
            throw new Error("Nije moguće dohvatiti role.");
        }

        const data = await response.json();

        if (!data) {
            roleSelect.innerHTML =
                '<option value="">Nema dostupnih rola</option>';
            return;
        }

        Object.entries(data).forEach(([roleName, roleData]) => {
            const option = document.createElement("option");

            option.value = roleName;
            option.textContent = roleName;

            roleSelect.appendChild(option);
        });

    } catch (error) {
        console.error("Greška pri učitavanju rola:", error);

        document.getElementById("editRole").innerHTML =
            '<option value="">Greška pri učitavanju</option>';
    }
}

async function saveNewUser() {

    const fields = document.getElementById("userEditFields");
    const inputs = fields.querySelectorAll("input, select");

    const data = {};

    inputs.forEach(input => {
        const key = input.dataset.key;

        if (!key) return;

        data[key] = input.value.trim();
    });

    if (
        !data.firstName ||
        !data.lastName ||
        !data.email ||
        !data.password ||
        !data.position
    ) {
        alert("Popuni sva obavezna polja označena sa *.");
        return;
    }

    const passwordRegex =
        /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

    if (!passwordRegex.test(data.password)) {
        alert(
            "Lozinka mora imati najmanje 8 znakova, " +
            "jedno veliko slovo, jedan broj i jedan specijalni znak."
        );
        return;
    }

    if (!window.currentUser) {
        alert("Niste prijavljeni.");
        return;
    }

    try {

        const currentUserResponse = await fetch(
            `${FIREBASE_URL}/users/${window.currentUser.uid}.json`
        );

        if (!currentUserResponse.ok) {
            throw new Error(
                "Nije moguće dohvatiti prijavljenog korisnika."
            );
        }

        const currentUserData =
            await currentUserResponse.json();

        if (!currentUserData?.company) {
            throw new Error(
                "Prijavljeni korisnik nema company."
            );
        }

        const companiesResponse = await fetch(
            `${FIREBASE_URL}/companies.json`
        );

        if (!companiesResponse.ok) {
            throw new Error(
                "Nije moguće dohvatiti companies."
            );
        }

        const companies =
            await companiesResponse.json();

        const companyExists =
            Object.values(companies || {}).some(
                company =>
                    company?.value === currentUserData.company
            );

        if (!companyExists) {
            throw new Error(
                `Company "${currentUserData.company}" ne postoji u companies.`
            );
        }

        const credential =
            await window.createManualFirebaseUser(
                data.email,
                data.password
            );

        const newUser =
            credential.user;

        const newUserData = {

            uid: newUser.uid,

            firstName: data.firstName,
            lastName: data.lastName,

            displayName:
                `${data.firstName} ${data.lastName}`,

            email: data.email,

            position: data.position,

            role: "user",

            company: currentUserData.company,

            preferredLanguage: "de",

            createdManually: true,
            useGps: true
        };

        const saveResponse = await fetch(
            `${FIREBASE_URL}/users/${newUser.uid}.json`,
            {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(newUserData)
            }
        );

        if (!saveResponse.ok) {
            throw new Error(
                "Korisnik je kreiran u Auth, ali nije spremljen u users."
            );
        }

        await window.logoutManualFirebaseUser();

        alert("Novi korisnik je uspješno kreiran.");

        closeUserEdit();

        await openUserManagement();

    } catch (error) {

        console.error(
            "Greška pri kreiranju korisnika:",
            error
        );

        alert(
            error.message ||
            "Nije moguće kreirati korisnika."
        );
    }
}

async function saveUser() {

    if (window.userEditMode === "new") {
        await saveNewUser();
    } else {
        await saveUserEdit();
    }
}

async function saveUserEdit() {

    if (!window.editingUserId) return;

    const fields = document.getElementById("userEditFields");
    const inputs = fields.querySelectorAll("input, select");

    const updates = {};

    inputs.forEach(input => {

        const key = input.dataset.key;

        if (!key) return;

        updates[key] = input.value;
    });

    try {

        const response = await fetch(
            `${FIREBASE_URL}/users/${window.editingUserId}.json`,
            {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(updates)
            }
        );

        if (!response.ok) {
            throw new Error("Korisnika nije moguće spremiti.");
        }

        alert("Korisnik je spremljen.");

        closeUserEdit();
        await openUserManagement();

    } catch (error) {

        console.error("Greška pri spremanju korisnika:", error);
        alert("Nije moguće spremiti korisnika.");
    }
}

function addUserParameter() {

    const fields = document.getElementById("userEditFields");

    const key = prompt(
        "Koji podatak želiš dodati?\n\n" +
        "Primjeri: address, email, job, jobArea, position, role"
    );

    if (!key) {
        return;
    }

    const trimmedKey = key.trim();

    if (!trimmedKey) {
        return;
    }

    const existing = fields.querySelector(
        `[data-key="${trimmedKey}"]`
    );

    if (existing) {
        alert("Taj podatak već postoji.");
        return;
    }

    const row = document.createElement("div");
    row.className = "user-edit-row";

    const label = document.createElement("label");
    label.textContent = trimmedKey + ":";

    const input = document.createElement("input");
    input.type = "text";
    input.value = "";
    input.dataset.key = trimmedKey;

    row.appendChild(label);
    row.appendChild(input);

    fields.appendChild(row);

    input.focus();
}

function closeUserManagement() {
    document.getElementById("userManagementModal").style.display = "none";
}

function closeUserEdit() {
    document.getElementById("userEditModal").style.display = "none";
}
