function showProcessing(text) {
    document.getElementById("processingText").textContent = text;
    document.getElementById("processingModal").style.display = "flex";
}

function hideProcessing() {
    document.getElementById("processingModal").style.display = "none";
}

async function processing(text, action) {
    const startTime = Date.now();

    showProcessing(text);

    try {
        return await action();
    } finally {
        const elapsed = Date.now() - startTime;
        const remaining = 150 - elapsed;

        if (remaining > 0) {
            await new Promise(resolve => setTimeout(resolve, remaining));
        }

        hideProcessing();
    }
}

/*
 * Firebase Realtime Database
 * Podaci se spremaju na server, ne u browser.
 */
var WERKREGIE_LOCAL_HOURS = ["localhost", "127.0.0.1"].includes(location.hostname) &&
    new URLSearchParams(location.search).get("localApprovals") === "1";
var WERKREGIE_HOURS_TEST_PROJECT = "demo-werkregie-hours";
var FIREBASE_URL = WERKREGIE_LOCAL_HOURS ? "http://127.0.0.1:9199" :
    "https://arbeitzeitde-default-rtdb.europe-west1.firebasedatabase.app";
