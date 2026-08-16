let pauseActive = false;
let workActive = false;

function updateWorkButtons() {
    const startButton = document.getElementById("startButton");
    const stopButton = document.getElementById("stopButton");
    const pauseButton = document.getElementById("pauseButton");

    if (!startButton || !stopButton || !pauseButton) {
        return;
    }

    if (workActive) {
        startButton.style.display = "none";
        stopButton.style.display = "block";

        pauseButton.disabled = false;
        pauseButton.classList.remove("inactive");
    } else {
        startButton.style.display = "block";
        stopButton.style.display = "none";

        pauseButton.disabled = true;
        pauseButton.classList.add("inactive");
    }
}

function updatePauseButtonText() {
    const pauseButton = document.getElementById("pauseButton");

    if (!pauseButton) {
        return;
    }

    pauseButton.textContent = pauseActive
        ? "⏹ ENDE PAUSE"
        : "🟠 PAUZA";
}

function updateUserStateText(type) {
    const userInfo = document.getElementById("userInfo");
    const user = window.currentUser;

    if (!userInfo || !user) {
        return;
    }

    const name =
        user.displayName ||
        user.email ||
        "";

    if (type === "START" || type === "ENDE_PAUSE") {
        userInfo.textContent = `${name} - 🟢 ArbaitZeit`;
    } else if (type === "PAUSE") {
        userInfo.textContent = `${name} - 🟡 PAUZA`;
    } else if (type === "STOP") {
        userInfo.textContent = `${name} - 🔴 STOP`;
    }
}

async function getUserRecords(userId) {
    if (!userId) {
        return [];
    }

    if (
        window.WorktimeStore &&
        typeof window.WorktimeStore.getAll === "function"
    ) {
        return await window.WorktimeStore.getAll(userId);
    }

    const response = await fetch(
        `${FIREBASE_URL}/memory.json`
    );

    if (!response.ok) {
        throw new Error("Firebase nije vratio podatke.");
    }

    const data = await response.json();

    if (!data) {
        return [];
    }

    return Object.values(data)
        .filter(record =>
            record.userId === userId
        )
        .sort((a, b) =>
            (a.timestamp || 0) - (b.timestamp || 0)
        );
}

async function checkPauseState(userId) {
    try {
        const records = await getUserRecords(userId);

        if (records.length === 0) {
            pauseActive = false;
            updatePauseButtonText();
            return;
        }

        const latestRecord = records[records.length - 1];

        pauseActive = latestRecord.type === "PAUSE";
        updatePauseButtonText();

    } catch (error) {
        console.error(
            "Greška pri provjeri pauze:",
            error
        );
    }
}

async function checkWorkState(userId) {
    try {
        const records = await getUserRecords(userId);

        if (records.length === 0) {
            workActive = false;
            pauseActive = false;

            updateWorkButtons();
            updatePauseButtonText();
            return;
        }

        const latestRecord =
            records[records.length - 1];

        workActive =
            latestRecord.type === "START" ||
            latestRecord.type === "PAUSE" ||
            latestRecord.type === "ENDE_PAUSE";

        pauseActive =
            latestRecord.type === "PAUSE";

        updateUserStateText(latestRecord.type);
        updateWorkButtons();
        updatePauseButtonText();

    } catch (error) {
        console.error(
            "Greška pri provjeri rada:",
            error
        );
    }
}

function formatTodayTime(timestamp) {
    const date = new Date(timestamp);

    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

async function loadTodaySummary() {
    const arrivalElement =
        document.getElementById("todayArrival");

    const pauseElement =
        document.getElementById("todayPause");

    const departureElement =
        document.getElementById("todayDeparture");

    if (
        !arrivalElement ||
        !pauseElement ||
        !departureElement
    ) {
        return;
    }

    arrivalElement.textContent = "—";
    pauseElement.textContent = "—";
    departureElement.textContent = "—";

    const user = window.currentUser;

    if (!user) {
        return;
    }

    try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);

        const records =
            (await getUserRecords(user.uid))
                .filter(record =>
                    record.timestamp >= today.getTime() &&
                    record.timestamp < tomorrow.getTime()
                )
                .sort((a, b) =>
                    a.timestamp - b.timestamp
                );

        const startRecord = records.find(record =>
            record.type === "START"
        );

        const stopRecords = records.filter(record =>
            record.type === "STOP"
        );

        const stopRecord =
            stopRecords.length > 0
                ? stopRecords[stopRecords.length - 1]
                : null;

        if (startRecord) {
            arrivalElement.textContent =
                formatTodayTime(
                    startRecord.timestamp
                );
        }

        if (stopRecord) {
            departureElement.textContent =
                formatTodayTime(
                    stopRecord.timestamp
                );
        }

        const pauses = [];

        for (let i = 0; i < records.length; i++) {
            if (records[i].type !== "PAUSE") {
                continue;
            }

            const pauseStart = records[i];

            const pauseEnd =
                records
                    .slice(i + 1)
                    .find(record =>
                        record.type === "ENDE_PAUSE"
                    );

            if (pauseEnd) {
                pauses.push(
                    `${formatTodayTime(pauseStart.timestamp)}–${formatTodayTime(pauseEnd.timestamp)}`
                );
            } else {
                pauses.push(
                    `${formatTodayTime(pauseStart.timestamp)}–…`
                );
            }
        }

        if (pauses.length > 0) {
            pauseElement.textContent =
                pauses.join(", ");
        }

    } catch (error) {
        console.error(
            "Greška pri učitavanju današnjeg pregleda:",
            error
        );
    }
}

async function getAddressFromCoordinates(
    latitude,
    longitude
) {
    const url =
        `https://nominatim.openstreetmap.org/reverse` +
        `?format=jsonv2` +
        `&lat=${latitude}` +
        `&lon=${longitude}` +
        `&zoom=18` +
        `&addressdetails=1` +
        `&accept-language=de`;

    const response = await fetch(url);

    if (!response.ok) {
        throw new Error(
            "Greška pri dohvaćanju adrese."
        );
    }

    const data = await response.json();
    const a = data.address || {};

    return `${a.road || ""} ${a.house_number || ""}, ${a.city || a.town || a.village || ""}, ${a.postcode || ""}`;
}

function setStatus(message, error = false) {
    const status =
        document.getElementById("status");

    if (!status) {
        return;
    }

    status.textContent = message;
    status.style.color =
        error ? "#d62828" : "#555";
}

async function saveWorktimeRecord(
    userId,
    record
) {
    if (
        window.WorktimeStore &&
        typeof window.WorktimeStore.addRecord === "function"
    ) {
        return await window.WorktimeStore.addRecord(
            userId,
            record
        );
    }

    const response = await fetch(
        `${FIREBASE_URL}/memory.json`,
        {
            method: "POST",
            headers: {
                "Content-Type":
                    "application/json"
            },
            body: JSON.stringify(record)
        }
    );

    if (!response.ok) {
        throw new Error(
            "Firebase nije prihvatio zapis."
        );
    }

    return await response.json();
}

async function refreshWorktimeDisplay(userId) {
    const results =
        await Promise.allSettled([
            loadMemory(),
            checkWorkState(userId),
            checkPauseState(userId),
            loadTodaySummary()
        ]);

    results.forEach(result => {
        if (result.status === "rejected") {
            console.error(
                "Greška pri osvježavanju prikaza:",
                result.reason
            );
        }
    });
}

async function addRecord(
    type,
    pauseMinutes = null
) {
    const user = window.currentUser;

    const processingText =
        type === "START"
            ? "Pokretanje rada..."
            : type === "STOP"
                ? "Zaustavljanje rada..."
                : "Spremanje...";

    if (!user) {
        alert("Niste prijavljeni.");
        return;
    }

    const userId = user.uid;

    await processing(
        processingText,
        async () => {

            if (
                type === "START" &&
                workActive
            ) {
                return;
            }

            if (
                type === "STOP" &&
                !workActive
            ) {
                return;
            }

            if (
                (
                    type === "PAUSE" ||
                    type === "ENDE_PAUSE"
                ) &&
                !workActive
            ) {
                return;
            }

            const now = new Date();

            const day =
                String(now.getDate())
                    .padStart(2, "0");

            const month =
                String(now.getMonth() + 1)
                    .padStart(2, "0");

            const year =
                now.getFullYear();

            const hours =
                String(now.getHours())
                    .padStart(2, "0");

            const minutes =
                String(now.getMinutes())
                    .padStart(2, "0");

            const dateTime =
                `${day}/${month}/${year} ${hours}:${minutes}`;

            let location = null;
            let address = null;

            if (
                type === "START" ||
                type === "STOP"
            ) {
                try {
                    const position =
                        await new Promise(
                            (resolve, reject) => {

                                navigator
                                    .geolocation
                                    .getCurrentPosition(
                                        resolve,
                                        reject,
                                        {
                                            enableHighAccuracy:
                                                true,

                                            timeout:
                                                10000,

                                            maximumAge:
                                                0
                                        }
                                    );
                            }
                        );

                    location = {
                        latitude:
                            position.coords.latitude,

                        longitude:
                            position.coords.longitude,

                        accuracy:
                            position.coords.accuracy
                    };

                    address =
                        await getAddressFromCoordinates(
                            location.latitude,
                            location.longitude
                        );

                } catch (error) {
                    console.error(
                        "GPS greška:",
                        error
                    );

                    setStatus(
                        "Nije moguće dobiti GPS lokaciju.",
                        true
                    );

                    return;
                }
            }

            const record = {
                userId: userId,
                dateTime: dateTime,
                type: type,
                pauseMinutes: pauseMinutes,
                timestamp: Date.now(),
                location: location,
                address: address
            };

            try {
                setStatus(
                    "Spremam na server..."
                );

                await saveWorktimeRecord(
                    userId,
                    record
                );

            } catch (error) {
                console.error(
                    "Greška pri spremanju zapisa:",
                    error
                );

                setStatus(
                    "Greška pri spremanju na server.",
                    true
                );

                alert(
                    "Nije moguće spremiti zapis u Firebase."
                );

                return;
            }

            /*
             * Firebase je POTVRDIO spremanje.
             * Tek sada mijenjamo stanje aplikacije.
             */

            if (type === "START") {
                workActive = true;
                pauseActive = false;

            } else if (type === "STOP") {
                workActive = false;
                pauseActive = false;

            } else if (type === "PAUSE") {
                pauseActive = true;

            } else if (
                type === "ENDE_PAUSE"
            ) {
                pauseActive = false;
            }

            updateUserStateText(type);
            updateWorkButtons();
            updatePauseButtonText();

            setStatus(
                "✓ Spremljeno na server."
            );

            /*
             * Refresh je odvojen od spremanja.
             * Ako refresh zeza, zapis ostaje spremljen
             * i gumbi već pokazuju ispravno stanje.
             */

            await refreshWorktimeDisplay(
                userId
            );
        }
    );
}

function togglePause() {
    if (!workActive) {
        return;
    }

    if (!pauseActive) {
        addRecord("PAUSE");
    } else {
        addRecord("ENDE_PAUSE");
    }
}

async function loadMemory() {
    try {
        const user = window.currentUser;

        if (!user) {
            setStatus(
                "Niste prijavljeni.",
                true
            );

            return;
        }

        const entries =
            await getUserRecords(
                user.uid
            );

        const table =
            document.getElementById(
                "records"
            );

        if (!table) {
            return;
        }

        table.innerHTML = "";

        if (entries.length === 0) {
            setStatus(
                "Memorija je prazna."
            );

            return;
        }

        const today = new Date();

        today.setHours(
            0,
            0,
            0,
            0
        );

        const fourDaysAgo =
            new Date(today);

        fourDaysAgo.setDate(
            today.getDate() - 3
        );

        const filteredByDate =
            entries
                .filter(record => {

                    const recordDate =
                        new Date(
                            record.timestamp
                        );

                    return (
                        recordDate >=
                        fourDaysAgo
                    );

                })
                .sort((a, b) =>
                    (b.timestamp || 0) -
                    (a.timestamp || 0)
                );

        filteredByDate.forEach(
            record => {

                if (
                    record.userId &&
                    record.dateTime &&
                    record.type
                ) {
                    appendRecord(
                        record,
                        entries
                    );
                }
            }
        );

        setStatus(
            `✓ Učitano ${filteredByDate.length} zapisa sa servera.`
        );

    } catch (error) {
        console.error(
            "Greška pri učitavanju memorije:",
            error
        );

        setStatus(
            "Greška pri učitavanju prikaza.",
            true
        );
    }
}

function appendRecord(
    record,
    allRecords
) {
    const table =
        document.getElementById(
            "records"
        );

    if (!table) {
        return;
    }

    const row =
        document.createElement("tr");

    const dateCell =
        document.createElement("td");

    dateCell.textContent =
        record.dateTime || "";

    const typeCell =
        document.createElement("td");

    typeCell.textContent =
        record.type === "START"
            ? "🟢 START"
            : record.type === "STOP"
                ? "🔴 STOP"
                : record.type || "";

    if (
        record.type === "ENDE_PAUSE"
    ) {
        const pauseRecord =
            allRecords
                .filter(r =>
                    r.type === "PAUSE" &&
                    r.timestamp <
                        record.timestamp
                )
                .sort((a, b) =>
                    b.timestamp -
                    a.timestamp
                )[0];

        if (pauseRecord) {
            const difference =
                record.timestamp -
                pauseRecord.timestamp;

            const totalMinutes =
                Math.floor(
                    difference / 60000
                );

            const pauseHours =
                Math.floor(
                    totalMinutes / 60
                );

            const pauseMinutes =
                totalMinutes % 60;

            typeCell.textContent =
                `🟠 Pause ${String(pauseHours).padStart(2, "0")}:${String(pauseMinutes).padStart(2, "0")}`;
        }
    }

    if (record.type === "START") {
        typeCell.className =
            "start-text";

    } else if (
        record.type === "STOP"
    ) {
        typeCell.className =
            "stop-text";
    }

    const locationCell =
        document.createElement("td");

    if (record.address) {
        locationCell.textContent =
            "📍 " + record.address;
    } else {
        locationCell.textContent =
            "-";
    }

    row.appendChild(dateCell);
    row.appendChild(typeCell);
    row.appendChild(locationCell);

    table.appendChild(row);
}