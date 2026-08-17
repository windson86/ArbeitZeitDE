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
var FIREBASE_URL = "https://arbeitzeitde-default-rtdb.europe-west1.firebasedatabase.app";
