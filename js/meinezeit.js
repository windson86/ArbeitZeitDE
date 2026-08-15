/*
 * ArbeitZeitDE EA - MEINE ZEIT
 *
 * Generic calendar for any selected user.
 * Today: personal user calls openMyTimeCalendar().
 * Later: editors can call openTimeCalendar(employeeUid, employeeName)
 * after access has been checked.
 */

let timeCalendarUserId = null;
let timeCalendarUserName = "";
let timeCalendarYear = new Date().getFullYear();
let timeCalendarMonth = new Date().getMonth();
let timeCalendarRecords = [];

function getCalendarLocale() {
    if (window.currentLanguage === "hr") return "hr-HR";
    if (window.currentLanguage === "en") return "en-GB";
    return "de-DE";
}

function formatCalendarHours(milliseconds) {
    const hours = milliseconds / 3600000;

    return new Intl.NumberFormat(getCalendarLocale(), {
        minimumFractionDigits: 0,
        maximumFractionDigits: 1
    }).format(hours);
}

function getDayBounds(year, month, day) {
    const start = new Date(year, month, day, 0, 0, 0, 0);
    const end = new Date(year, month, day + 1, 0, 0, 0, 0);

    return {
        start: start.getTime(),
        end: end.getTime()
    };
}

function calculateWorkedMilliseconds(records, year, month, day) {

    const bounds = getDayBounds(year, month, day);

    const dayRecords = records
        .filter(record =>
            Number(record.timestamp) >= bounds.start &&
            Number(record.timestamp) < bounds.end
        )
        .sort((a, b) => Number(a.timestamp) - Number(b.timestamp));

    if (dayRecords.length === 0) {
        return null;
    }

    let sessionStart = null;
    let pauseStart = null;
    let pausedMilliseconds = 0;
    let totalMilliseconds = 0;
    let hasCompletedOrActiveSession = false;

    dayRecords.forEach(record => {

        const timestamp = Number(record.timestamp);

        if (record.type === "START") {

            if (sessionStart === null) {
                sessionStart = timestamp;
                pauseStart = null;
                pausedMilliseconds = 0;
                hasCompletedOrActiveSession = true;
            }

            return;
        }

        if (record.type === "PAUSE") {

            if (sessionStart !== null && pauseStart === null) {
                pauseStart = timestamp;
            }

            return;
        }

        if (record.type === "ENDE_PAUSE") {

            if (sessionStart !== null && pauseStart !== null) {
                pausedMilliseconds += Math.max(0, timestamp - pauseStart);
                pauseStart = null;
            }

            return;
        }

        if (record.type === "STOP" && sessionStart !== null) {

            let sessionEnd = timestamp;
            let sessionPaused = pausedMilliseconds;

            if (pauseStart !== null) {
                sessionPaused += Math.max(0, sessionEnd - pauseStart);
            }

            totalMilliseconds += Math.max(
                0,
                sessionEnd - sessionStart - sessionPaused
            );

            sessionStart = null;
            pauseStart = null;
            pausedMilliseconds = 0;
        }
    });

    // For the current day, show elapsed hours so far while work is active.
    const now = new Date();

    if (
        sessionStart !== null &&
        year === now.getFullYear() &&
        month === now.getMonth() &&
        day === now.getDate()
    ) {
        let sessionEnd = Date.now();
        let sessionPaused = pausedMilliseconds;

        if (pauseStart !== null) {
            sessionPaused += Math.max(0, sessionEnd - pauseStart);
        }

        totalMilliseconds += Math.max(
            0,
            sessionEnd - sessionStart - sessionPaused
        );
    }

    if (!hasCompletedOrActiveSession && totalMilliseconds === 0) {
        return null;
    }

    return totalMilliseconds;
}

function buildCalendarWeekdays(container) {

    const locale = getCalendarLocale();
    const monday = new Date(2026, 0, 5);

    for (let i = 0; i < 7; i++) {

        const date = new Date(monday);
        date.setDate(monday.getDate() + i);

        const weekday = document.createElement("div");
        weekday.className = "time-calendar-weekday";

        weekday.textContent =
            new Intl.DateTimeFormat(locale, {
                weekday: "short"
            })
            .format(date)
            .replace(".", "");

        container.appendChild(weekday);
    }
}

function renderTimeCalendar() {

    const grid = document.getElementById("timeCalendarGrid");
    const monthLabel = document.getElementById("timeCalendarMonth");
    const totalLabel = document.getElementById("timeCalendarTotal");
    const message = document.getElementById("timeCalendarMessage");

    if (!grid || !monthLabel || !totalLabel || !message) {
        return;
    }

    grid.innerHTML = "";
    message.textContent = "";

    const locale = getCalendarLocale();

    monthLabel.textContent =
        new Intl.DateTimeFormat(locale, {
            month: "long",
            year: "numeric"
        }).format(
            new Date(timeCalendarYear, timeCalendarMonth, 1)
        );

    buildCalendarWeekdays(grid);

    const firstDay = new Date(
        timeCalendarYear,
        timeCalendarMonth,
        1
    );

    // JS Sunday=0. Calendar Monday=0.
    const mondayOffset =
        (firstDay.getDay() + 6) % 7;

    for (let i = 0; i < mondayOffset; i++) {
        const empty = document.createElement("div");
        empty.className = "time-calendar-day empty";
        grid.appendChild(empty);
    }

    const daysInMonth =
        new Date(
            timeCalendarYear,
            timeCalendarMonth + 1,
            0
        ).getDate();

    let monthTotal = 0;
    let daysWithTime = 0;
    const now = new Date();

    for (let day = 1; day <= daysInMonth; day++) {

        const cell = document.createElement("div");
        cell.className = "time-calendar-day";

        if (
            day === now.getDate() &&
            timeCalendarMonth === now.getMonth() &&
            timeCalendarYear === now.getFullYear()
        ) {
            cell.classList.add("today");
        }

        const number = document.createElement("span");
        number.className = "time-calendar-day-number";
        number.textContent = day;

        const workedMilliseconds =
            calculateWorkedMilliseconds(
                timeCalendarRecords,
                timeCalendarYear,
                timeCalendarMonth,
                day
            );

        if (
            workedMilliseconds !== null &&
            workedMilliseconds > 0
        ) {
            const hours = document.createElement("span");
            hours.className = "time-calendar-day-hours";
            hours.textContent =
                formatCalendarHours(workedMilliseconds);

            number.appendChild(hours);

            monthTotal += workedMilliseconds;
            daysWithTime++;
        }

        cell.appendChild(number);

        cell.onclick = function() {
            if (typeof window.openTimeDayDetails === "function") {
                window.openTimeDayDetails(
                    timeCalendarUserId,
                    timeCalendarYear,
                    timeCalendarMonth,
                    day
                );
            }
        };

        grid.appendChild(cell);
    }

    totalLabel.textContent =
        `${t("calendarTotalLabel")}: ${formatCalendarHours(monthTotal)} h`;

    if (daysWithTime === 0) {
        message.textContent = t("calendarNoData");
    }
}

async function loadTimeCalendarRecords() {

    const message = document.getElementById("timeCalendarMessage");

    if (message) {
        message.textContent = t("calendarLoading");
    }

    try {

        const response = await fetch(
            `${FIREBASE_URL}/memory.json`
        );

        if (!response.ok) {
            throw new Error(
                "Firebase nije vratio podatke."
            );
        }

        const data = await response.json();

        timeCalendarRecords =
            Object.values(data || {})
                .filter(record =>
                    record.userId === timeCalendarUserId
                );

        renderTimeCalendar();

    } catch (error) {

        console.error(
            "Greška pri učitavanju MEINE ZEIT kalendara:",
            error
        );

        timeCalendarRecords = [];

        if (message) {
            message.textContent =
                t("calendarLoadError");
        }
    }
}

async function openTimeCalendar(userId, userName = "") {

    if (!userId) {
        return;
    }

    timeCalendarUserId = userId;
    timeCalendarUserName = userName || "";

    const now = new Date();

    timeCalendarYear = now.getFullYear();
    timeCalendarMonth = now.getMonth();

    const modal =
        document.getElementById("timeCalendarModal");

    const userElement =
        document.getElementById("timeCalendarUser");

    if (userElement) {
        userElement.textContent =
            timeCalendarUserName;
    }

    if (modal) {
        modal.style.display = "flex";
    }

    await loadTimeCalendarRecords();
}

async function openMyTimeCalendar() {

    const user = window.currentUser;

    if (!user) {
        return;
    }

    await openTimeCalendar(
        user.uid,
        user.displayName || user.email || ""
    );
}

function closeTimeCalendar() {

    const modal =
        document.getElementById("timeCalendarModal");

    if (modal) {
        modal.style.display = "none";
    }
}

function changeTimeCalendarMonth(direction) {

    timeCalendarMonth += direction;

    if (timeCalendarMonth < 0) {
        timeCalendarMonth = 11;
        timeCalendarYear--;
    }

    if (timeCalendarMonth > 11) {
        timeCalendarMonth = 0;
        timeCalendarYear++;
    }

    renderTimeCalendar();
}

window.refreshTimeCalendarLanguage = function() {

    const modal =
        document.getElementById("timeCalendarModal");

    if (
        modal &&
        modal.style.display === "flex"
    ) {
        renderTimeCalendar();
    }
};

window.openTimeCalendar = openTimeCalendar;
window.openMyTimeCalendar = openMyTimeCalendar;
window.closeTimeCalendar = closeTimeCalendar;
window.changeTimeCalendarMonth = changeTimeCalendarMonth;
