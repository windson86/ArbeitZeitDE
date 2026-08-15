async function openPositionManagement() {

    document.getElementById("positionManagementModal").style.display = "flex";

    await loadPositions();
}

async function loadPositions() {

    const positionList =
        document.getElementById("positionList");

    positionList.innerHTML =
        "Učitavam pozicije...";

    try {

        const response = await fetch(
            `${FIREBASE_URL}/positions.json`
        );

        if (!response.ok) {
            throw new Error(
                "Nije moguće dohvatiti pozicije."
            );
        }

        const data = await response.json();

        positionList.innerHTML = "";

        if (!data) {
            positionList.textContent =
                "Nema dostupnih pozicija.";
            return;
        }

        Object.entries(data).forEach(
    ([positionKey, positionName]) => {

        const input =
            document.createElement("input");

        input.type = "text";
        input.value = positionName;
        input.dataset.key = positionKey;

        positionList.appendChild(input);
    }
);

    } catch (error) {

        console.error(
            "Greška pri učitavanju pozicija:",
            error
        );

        positionList.textContent =
            "Greška pri učitavanju pozicija.";
    }
}

function addPosition() {

    const positionList =
        document.getElementById("positionList");

    const input =
        document.createElement("input");

    input.type = "text";
    input.placeholder = "Nova pozicija";

    positionList.appendChild(input);

    input.focus();
}

async function savePositions() {

    const positionList =
        document.getElementById("positionList");

    const inputs =
        positionList.querySelectorAll("input");

    const positions = {};

    inputs.forEach((input, index) => {

        const positionName =
            input.value.trim();

        if (!positionName) {
            return;
        }

        const key =
            input.dataset.key || "position_" + Date.now() + "_" + index;

        positions[key] = positionName;
    });

    try {

        const response = await fetch(
            `${FIREBASE_URL}/positions.json`,
            {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(positions)
            }
        );

        if (!response.ok) {
            throw new Error(
                "Pozicije nije moguće spremiti."
            );
        }

        alert("Pozicije su spremljene.");

        await loadPositions();

    } catch (error) {

        console.error(
            "Greška pri spremanju pozicija:",
            error
        );

        alert(
            "Nije moguće spremiti pozicije."
        );
    }
}

function closePositionManagement() {

    document.getElementById(
        "positionManagementModal"
    ).style.display = "none";
}
