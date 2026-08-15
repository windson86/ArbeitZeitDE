let pauseActive = false;
let workActive = false;

function updateWorkButtons() {
    const startButton = document.getElementById("startButton");
    const stopButton = document.getElementById("stopButton");
    const pauseButton = document.getElementById("pauseButton");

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

async function checkPauseState(userId) {
    try {

        const response = await fetch(
            `${FIREBASE_URL}/memory.json`
        );

        if (!response.ok) {
            throw new Error("Firebase nije vratio podatke.");
        }

        const data = await response.json();

        if (!data) {
            pauseActive = false;
            return;
        }

        const entries = Object.values(data);

        const userEntries = entries.filter(record =>
            record.userId === userId
        );

        if (userEntries.length === 0) {
            pauseActive = false;
            return;
        }

        userEntries.sort((a, b) =>
            (b.timestamp || 0) - (a.timestamp || 0)
        );

const latestRecord = userEntries[0];
const userInfo = document.getElementById("userInfo");

if (latestRecord.type === "START") {
    userInfo.textContent = window.currentUser.displayName + " - ArbaitZeit";
} else if (latestRecord.type === "STOP") {
    userInfo.textContent = window.currentUser.displayName + " - ArbaitFraj";
}

        if (latestRecord.type === "PAUSE") {
            pauseActive = true;
        } else {
            pauseActive = false;
        }

    } catch (error) {

        console.error("Greška pri provjeri pauze:", error);

    }
}

async function checkWorkState(userId) {
    try {

        const response = await fetch(
            `${FIREBASE_URL}/memory.json`
        );

        if (!response.ok) {
            throw new Error("Firebase nije vratio podatke.");
        }

        const data = await response.json();

        if (!data) {
            workActive = false;
            updateWorkButtons();
            return;
        }

        const entries = Object.values(data);

        const userEntries = entries.filter(record =>
            record.userId === userId
        );

        if (userEntries.length === 0) {
            workActive = false;
            updateWorkButtons();
            return;
        }

        userEntries.sort((a, b) =>
            (b.timestamp || 0) - (a.timestamp || 0)
        );

        const latestRecord = userEntries[0];

        workActive = latestRecord.type === "START" ||
                     latestRecord.type === "PAUSE" ||
                     latestRecord.type === "ENDE_PAUSE";

const userInfo = document.getElementById("userInfo");

if (
    latestRecord.type === "START" ||
    latestRecord.type === "ENDE_PAUSE"
) {
    userInfo.textContent =
        window.currentUser.displayName + " - 🟢 ArbaitZeit";

} else if (latestRecord.type === "PAUSE") {

    userInfo.textContent =
        window.currentUser.displayName + " - 🟡 PAUZA";

} else if (latestRecord.type === "STOP") {

    userInfo.textContent =
        window.currentUser.displayName + " - 🔴 STOP";
}

        updateWorkButtons();

    } catch (error) {

        console.error("Greška pri provjeri rada:", error);

    }
}

function formatTodayTime(timestamp) {
    const date = new Date(timestamp);

    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

async function loadTodaySummary() {

    const arrivalElement = document.getElementById("todayArrival");
    const pauseElement = document.getElementById("todayPause");
    const departureElement = document.getElementById("todayDeparture");

    if (!arrivalElement || !pauseElement || !departureElement) {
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

        const response = await fetch(
            `${FIREBASE_URL}/memory.json`
        );

        if (!response.ok) {
            throw new Error("Firebase nije vratio podatke.");
        }

        const data = await response.json();

        if (!data) {
            return;
        }

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const tomorrow = new Date(today);
        tomorrow.setDate(today.getDate() + 1);

        const records = Object.values(data)
            .filter(record =>
                record.userId === user.uid &&
                record.timestamp >= today.getTime() &&
                record.timestamp < tomorrow.getTime()
            )
            .sort((a, b) => a.timestamp - b.timestamp);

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
                formatTodayTime(startRecord.timestamp);
        }

        if (stopRecord) {
            departureElement.textContent =
                formatTodayTime(stopRecord.timestamp);
        }

        const pauses = [];

        for (let i = 0; i < records.length; i++) {

            if (records[i].type !== "PAUSE") {
                continue;
            }

            const pauseStart = records[i];

            const pauseEnd = records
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
            pauseElement.textContent = pauses.join(", ");
        }

    } catch (error) {

        console.error(
            "Greška pri učitavanju današnjeg pregleda:",
            error
        );
    }
}

async function getAddressFromCoordinates(latitude, longitude) {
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
        throw new Error("Greška pri dohvaćanju adrese.");
    }

    const data = await response.json();
const a = data.address;

return `${a.road || ""} ${a.house_number || ""}, ${a.city || a.town || a.village || ""}, ${a.postcode || ""}`;
}

function setStatus(message, error = false) {
const status = document.getElementById("status");
status.textContent = message;
status.style.color = error ? "#d62828" : "#555";
}

async function addRecord(type, pauseMinutes = null) {

const user = window.currentUser;

const processingText =
    type === "START" ? "Pokretanje rada..." :
    type === "STOP" ? "Zaustavljanje rada..." :
    "Spremanje...";

if (!user) {
    alert("Niste prijavljeni.");
    return;
}

const userId = user.uid;

await processing(processingText, async () => {

if (type === "START" && workActive) {
    return;
}

if (type === "STOP" && !workActive) {
    return;
}

if (type === "START") {
    workActive = true;
}

if (type === "STOP") {
    workActive = false;
}

const now = new Date();

const day = String(now.getDate()).padStart(2, "0");
const month = String(now.getMonth() + 1).padStart(2, "0");
const year = now.getFullYear();

const hours = String(now.getHours()).padStart(2, "0");
const minutes = String(now.getMinutes()).padStart(2, "0");

const dateTime =
`${day}/${month}/${year} ${hours}:${minutes}`;

let location = null;
let address = null;

if (type === "START" || type === "STOP") {
    try {
        const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(
                resolve,
                reject,
                {
                    enableHighAccuracy: true,
                    timeout: 10000,
                    maximumAge: 0
                }
            );
        });

        location = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy
        };

address = await getAddressFromCoordinates(
    location.latitude,
    location.longitude
);

    } catch (error) {
        console.error("GPS greška:", error);

        if (type === "START") {
            workActive = false;
        }

        if (type === "STOP") {
            workActive = true;
        }

        setStatus("Nije moguće dobiti GPS lokaciju.", true);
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
address: address,
};

if (type === "START") {
     alert(
    "START PODACI\n\n" +
    "Datum i vrijeme: " + dateTime + "\n" +
    "Tip: " + type + "\n" +
    "Timestamp: " + record.timestamp + "\n" +
    "Adresa: " + address
);
}

try {

setStatus("Spremam u memoriju...");

const response = await fetch(
`${FIREBASE_URL}/memory.json`,
{
method: "POST",
headers: {
"Content-Type": "application/json"
},
body: JSON.stringify(record)
}
);

if (!response.ok) {
throw new Error("Firebase nije prihvatio zapis.");
}

await loadMemory();
await checkWorkState(userId);
await loadTodaySummary();

setStatus("✓ Spremljeno na server.");

} catch (error) {

console.error(error);
setStatus("Greška pri spremanju u memoriju.", true);

alert("Nije moguće spremiti zapis u Firebase.");

}
});
}

function togglePause() {

    const button = document.getElementById("pauseButton");

    if (!pauseActive) {

        pauseActive = true;

        button.textContent = "⏹ ENDE PAUSE";

        addRecord("PAUSE");

    } else {

        pauseActive = false;

        button.textContent = "🟠 PAUZA";

        addRecord("ENDE_PAUSE");

    }
}

async function loadMemory() {

try {

setStatus("Učitavam memoriju...");

const response = await fetch(
`${FIREBASE_URL}/memory.json`
);

if (!response.ok) {
throw new Error("Firebase nije vratio podatke.");
}

const data = await response.json();

const table = document.getElementById("records");
table.innerHTML = "";

if (!data) {
setStatus("Memorija je prazna.");
return;
}

const entries = Object.values(data);

const user = window.currentUser;

if (!user) {
    setStatus("Niste prijavljeni.", true);
    return;
}

const filteredEntries = entries.filter(record =>
    record.userId === user.uid
);

const today = new Date();
today.setHours(0, 0, 0, 0);

const fourDaysAgo = new Date(today);
fourDaysAgo.setDate(today.getDate() - 3);

const filteredByDate = filteredEntries.filter(record => {
    const recordDate = new Date(record.timestamp);
    return recordDate >= fourDaysAgo;
});

filteredByDate.reverse();

filteredByDate.forEach(record => {
    if (record.userId && record.dateTime && record.type) {
        appendRecord(record, filteredEntries);
    }
});

setStatus(`✓ Učitano ${filteredByDate.length} zapisa sa servera.`);

} catch (error) {

console.error(error);
setStatus("Greška pri učitavanju memorije.", true);

alert("Nije moguće učitati memoriju iz Firebasea.");

}

}

function appendRecord(record, allRecords) {

const table = document.getElementById("records");
const row = document.createElement("tr");

const dateCell = document.createElement("td");
dateCell.textContent = record.dateTime || "";

const typeCell = document.createElement("td");
typeCell.textContent =
record.type === "START"
? "🟢 START"
: record.type === "STOP"
? "🔴 STOP"
: record.type || "";

if (record.type === "ENDE_PAUSE") {
    const pauseRecord = allRecords
        .filter(r =>
            r.type === "PAUSE" &&
            r.timestamp < record.timestamp
        )
        .sort((a, b) => b.timestamp - a.timestamp)[0];

    if (pauseRecord) {
        const difference = record.timestamp - pauseRecord.timestamp;
        const totalMinutes = Math.floor(difference / 60000);
        const hours = Math.floor(totalMinutes / 60);
        const minutes = totalMinutes % 60;

        typeCell.textContent =
            `🟠 Pause ${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
    }
}

if (record.type === "START") {
typeCell.className = "start-text";
} else if (record.type === "STOP") {
typeCell.className = "stop-text";
}

const locationCell = document.createElement("td");

if (record.address) {
    locationCell.textContent = "📍 " + record.address;
} else {
    locationCell.textContent = "-";
}

row.appendChild(dateCell);
row.appendChild(typeCell);
row.appendChild(locationCell);

table.appendChild(row);

}

const memoryButton = document.getElementById("memoryButton");
