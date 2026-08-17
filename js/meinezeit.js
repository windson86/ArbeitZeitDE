/*
 * ArbeitZeitDE EA - MEINE ZEIT
 *
 * Personal calendar always opens for currentUser.
 * Independent users (createdManually !== true) may long-press a date for 600 ms
 * to correct START/STOP. Reports may open the same calendar with editor/programer
 * edit rights after reports.js validates company access.
 */

let timeCalendarUserId = null;
let timeCalendarUserName = "";
let timeCalendarYear = new Date().getFullYear();
let timeCalendarMonth = new Date().getMonth();
let timeCalendarRecords = [];
let timeCalendarCanEdit = false;
let timeCalendarEditContext = "personal";
let timeCalendarUserData = null;
let timeEditState = null;

const TIME_LONG_PRESS_MS = 600;
const TIME_LONG_PRESS_MOVE_PX = 12;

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

    if (dayRecords.length === 0) return null;

    let sessionStart = null;
    let pauseStart = null;
    let pausedMilliseconds = 0;
    let totalMilliseconds = 0;
    let hasSession = false;

    dayRecords.forEach(record => {
        const timestamp = Number(record.timestamp);

        if (record.type === "START") {
            if (sessionStart === null) {
                sessionStart = timestamp;
                pauseStart = null;
                pausedMilliseconds = 0;
                hasSession = true;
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
            let sessionPaused = pausedMilliseconds;

            if (pauseStart !== null) {
                sessionPaused += Math.max(0, timestamp - pauseStart);
            }

            totalMilliseconds += Math.max(
                0,
                timestamp - sessionStart - sessionPaused
            );

            sessionStart = null;
            pauseStart = null;
            pausedMilliseconds = 0;
        }
    });

    const now = new Date();

    if (
        sessionStart !== null &&
        year === now.getFullYear() &&
        month === now.getMonth() &&
        day === now.getDate()
    ) {
        let sessionPaused = pausedMilliseconds;

        if (pauseStart !== null) {
            sessionPaused += Math.max(0, Date.now() - pauseStart);
        }

        totalMilliseconds += Math.max(
            0,
            Date.now() - sessionStart - sessionPaused
        );
    }

    if (!hasSession && totalMilliseconds === 0) return null;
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
        weekday.textContent = new Intl.DateTimeFormat(locale, {
            weekday: "short"
        }).format(date).replace(".", "");

        container.appendChild(weekday);
    }
}

function formatTimeInput(timestamp) {
    if (!timestamp) return "";
    const date = new Date(Number(timestamp));
    return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function attachDayInteraction(cell, day) {
    let timer = null;
    let startX = 0;
    let startY = 0;
    let suppressClickUntil = 0;

    function cancelTimer() {
        if (timer) clearTimeout(timer);
        timer = null;
        cell.classList.remove("long-press-active");
    }

    if (timeCalendarCanEdit) {
        cell.addEventListener("pointerdown", event => {
            if (event.pointerType === "mouse" && event.button !== 0) return;

            startX = event.clientX;
            startY = event.clientY;
            cell.classList.add("long-press-active");

            timer = setTimeout(() => {
                timer = null;
                cell.classList.remove("long-press-active");
                suppressClickUntil = Date.now() + 900;
                openWorktimeEditForDay(
                    timeCalendarUserId,
                    timeCalendarYear,
                    timeCalendarMonth,
                    day
                );
            }, TIME_LONG_PRESS_MS);
        });

        cell.addEventListener("pointermove", event => {
            if (!timer) return;
            const distance = Math.hypot(
                event.clientX - startX,
                event.clientY - startY
            );
            if (distance > TIME_LONG_PRESS_MOVE_PX) cancelTimer();
        });

        ["pointerup", "pointercancel", "pointerleave"].forEach(type => {
            cell.addEventListener(type, cancelTimer);
        });

        cell.addEventListener("contextmenu", event => {
            event.preventDefault();
        });
    }

    cell.addEventListener("click", event => {
        if (Date.now() < suppressClickUntil) {
            event.preventDefault();
            event.stopPropagation();
            return;
        }

        if (typeof window.openTimeDayDetails === "function") {
            window.openTimeDayDetails(
                timeCalendarUserId,
                timeCalendarYear,
                timeCalendarMonth,
                day
            );
        }
    });
}

function renderTimeCalendar() {
    const grid = document.getElementById("timeCalendarGrid");
    const monthLabel = document.getElementById("timeCalendarMonth");
    const totalLabel = document.getElementById("timeCalendarTotal");
    const message = document.getElementById("timeCalendarMessage");

    if (!grid || !monthLabel || !totalLabel || !message) return;

    grid.innerHTML = "";
    message.textContent = "";

    const locale = getCalendarLocale();
    monthLabel.textContent = new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric"
    }).format(new Date(timeCalendarYear, timeCalendarMonth, 1));

    buildCalendarWeekdays(grid);

    const firstDay = new Date(timeCalendarYear, timeCalendarMonth, 1);
    const mondayOffset = (firstDay.getDay() + 6) % 7;

    for (let i = 0; i < mondayOffset; i++) {
        const empty = document.createElement("div");
        empty.className = "time-calendar-day empty";
        grid.appendChild(empty);
    }

    const daysInMonth = new Date(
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
        cell.appendChild(number);

        const workedMilliseconds = calculateWorkedMilliseconds(
            timeCalendarRecords,
            timeCalendarYear,
            timeCalendarMonth,
            day
        );

        if (workedMilliseconds !== null && workedMilliseconds > 0) {
            const hours = document.createElement("span");
            hours.className = "time-calendar-day-hours";
            hours.textContent = `${formatCalendarHours(workedMilliseconds)} h`;
            cell.appendChild(hours);

            monthTotal += workedMilliseconds;
            daysWithTime++;
        }

        attachDayInteraction(cell, day);
        grid.appendChild(cell);
    }

    totalLabel.textContent = `${t("calendarTotalLabel")}: ${formatCalendarHours(monthTotal)} h`;

    if (daysWithTime === 0) {
        message.textContent = t("calendarNoData");
    }
}

async function loadTimeCalendarRecords() {
    const message = document.getElementById("timeCalendarMessage");
    if (message) message.textContent = t("calendarLoading");

    try {
        timeCalendarRecords = await window.WorktimeStore.getMonth(
            timeCalendarUserId,
            timeCalendarYear,
            timeCalendarMonth
        );
        renderTimeCalendar();
    } catch (error) {
        console.error("Greška pri učitavanju MEINE ZEIT kalendara:", error);
        timeCalendarRecords = [];
        if (message) message.textContent = t("calendarLoadError");
    }
}

async function canEditCurrentCalendarTarget() {
    const currentUser = window.currentUser;
    if (!currentUser || !timeCalendarUserId) return false;

    if (timeCalendarEditContext === "reports") {
        if (typeof window.canEditReportedWorktime !== "function") return false;
        return await window.canEditReportedWorktime(timeCalendarUserId);
    }

    if (currentUser.uid !== timeCalendarUserId) return false;

    const profile = timeCalendarUserData ||
        await window.WorktimeStore.getUserProfile(timeCalendarUserId);

    return profile?.createdManually !== true;
}

async function openWorktimeEditForDay(userId, year, month, day) {
    if (!timeCalendarCanEdit || userId !== timeCalendarUserId) return;

    try {
        if (!(await canEditCurrentCalendarTarget())) {
            alert(t("timeEditAccessDenied"));
            return;
        }

        const dayRecords = await window.WorktimeStore.getDay(
            userId,
            year,
            month,
            day
        );

        const startRecord = dayRecords.find(record => record.type === "START") || null;
        const stopRecords = dayRecords.filter(record => record.type === "STOP");
        const stopRecord = stopRecords.length ? stopRecords[stopRecords.length - 1] : null;

        timeEditState = {
            userId,
            year,
            month,
            day,
            startRecord,
            stopRecord
        };

        const dateElement = document.getElementById("timeEditDate");
        const startInput = document.getElementById("timeEditStart");
        const endInput = document.getElementById("timeEditEnd");
        const modal = document.getElementById("worktimeEditModal");

        if (dateElement) {
            dateElement.textContent = new Intl.DateTimeFormat(getCalendarLocale(), {
                day: "2-digit",
                month: "2-digit",
                year: "numeric"
            }).format(new Date(year, month, day));
        }

        if (startInput) startInput.value = formatTimeInput(startRecord?.timestamp);
        if (endInput) endInput.value = formatTimeInput(stopRecord?.timestamp);
        if (modal) modal.style.display = "flex";
    } catch (error) {
        console.error("Open worktime edit error:", error);
        alert(t("timeEditSaveError"));
    }
}

function closeWorktimeEdit() {
    const modal = document.getElementById("worktimeEditModal");
    if (modal) modal.style.display = "none";
    timeEditState = null;
}

async function saveWorktimeEdit() {
    if (!timeEditState || !window.currentUser) return;

    if (!(await canEditCurrentCalendarTarget())) {
        alert(t("timeEditAccessDenied"));
        closeWorktimeEdit();
        return;
    }

    const startInput = document.getElementById("timeEditStart")?.value || "";
    const endInput = document.getElementById("timeEditEnd")?.value || "";
    const state = timeEditState;

    const existingStartTime = formatTimeInput(state.startRecord?.timestamp);
    const existingEndTime = formatTimeInput(state.stopRecord?.timestamp);

    // Clearing an existing value does not delete it. Empty only means "do not add".
    const effectiveStart = startInput || existingStartTime;
    const effectiveEnd = endInput || existingEndTime;

    const startTimestamp = effectiveStart
        ? window.WorktimeStore.timestampForTime(state.year, state.month, state.day, effectiveStart)
        : null;
    const endTimestamp = effectiveEnd
        ? window.WorktimeStore.timestampForTime(state.year, state.month, state.day, effectiveEnd)
        : null;

    if (
        startTimestamp !== null &&
        endTimestamp !== null &&
        endTimestamp <= startTimestamp
    ) {
        alert(t("timeEditInvalidRange"));
        return;
    }

    const saveAction = async () => {
        const editedAt = Date.now();
        const editedBy = window.currentUser.uid;

        async function saveType(type, enteredValue, existingRecord) {
            if (!enteredValue) return;

            const timestamp = window.WorktimeStore.timestampForTime(
                state.year,
                state.month,
                state.day,
                enteredValue
            );

            if (existingRecord) {
                if (Number(existingRecord.timestamp) === Number(timestamp)) return;

                await window.WorktimeStore.updateRecord(existingRecord, {
                    timestamp,
                    dateTime: window.WorktimeStore.formatDateTime(timestamp),
                    manualEdit: true,
                    editedBy,
                    editedAt
                });
                return;
            }

            await window.WorktimeStore.addRecord(state.userId, {
                userId: state.userId,
                dateTime: window.WorktimeStore.formatDateTime(timestamp),
                type,
                pauseMinutes: null,
                timestamp,
                location: null,
                address: null,
                manualEdit: true,
                manualCreated: true,
                editedBy,
                editedAt
            });
        }

        await saveType("START", startInput, state.startRecord);
        await saveType("STOP", endInput, state.stopRecord);
    };

    try {
        if (typeof window.processing === "function") {
            await window.processing(t("timeEditSaving"), saveAction);
        } else {
            await saveAction();
        }

        closeWorktimeEdit();
        await loadTimeCalendarRecords();

        const message = document.getElementById("timeCalendarMessage");
        if (message) message.textContent = t("timeEditSaved");

        if (window.currentUser.uid === timeCalendarUserId) {
            if (typeof window.refreshMainAppState === "function") {
                await window.refreshMainAppState();
            } else if (typeof window.checkWorkState === "function") {
                await window.checkWorkState(timeCalendarUserId);
            }
            if (typeof window.loadTodaySummary === "function") {
                await window.loadTodaySummary();
            }
            if (typeof window.loadMemory === "function") {
                await window.loadMemory();
            }
        }
    } catch (error) {
        console.error("Save worktime edit error:", error);
        alert(t("timeEditSaveError"));
    }
}

async function openTimeCalendar(userId, userName = "", options = {}) {
    if (!userId) return;

    timeCalendarUserId = userId;
    timeCalendarUserName = userName || "";
    timeCalendarCanEdit = options.canEdit === true;
    timeCalendarEditContext = options.editContext || "personal";
    timeCalendarUserData = options.userData || null;

    const now = new Date();
    timeCalendarYear = now.getFullYear();
    timeCalendarMonth = now.getMonth();

    const modal = document.getElementById("timeCalendarModal");
    const userElement = document.getElementById("timeCalendarUser");

    if (userElement) userElement.textContent = timeCalendarUserName;
    if (modal) modal.style.display = "flex";

    await loadTimeCalendarRecords();
}

async function openMyTimeCalendar() {
    const user = window.currentUser;
    if (!user) return;

    try {
        const userData = await window.WorktimeStore.getUserProfile(user.uid);

        await openTimeCalendar(
            user.uid,
            user.displayName || user.email || "",
            {
                canEdit: userData?.createdManually !== true,
                editContext: "personal",
                userData
            }
        );
    } catch (error) {
        console.error("Open MY TIME error:", error);
        await openTimeCalendar(
            user.uid,
            user.displayName || user.email || "",
            { canEdit: false, editContext: "personal" }
        );
    }
}

function closeTimeCalendar() {
    closeWorktimeEdit();
    const modal = document.getElementById("timeCalendarModal");
    if (modal) modal.style.display = "none";
    if (typeof window.refreshMainAppState === "function") {
        void window.refreshMainAppState();
    }
}

async function changeTimeCalendarMonth(direction) {
    timeCalendarMonth += direction;

    if (timeCalendarMonth < 0) {
        timeCalendarMonth = 11;
        timeCalendarYear--;
    }

    if (timeCalendarMonth > 11) {
        timeCalendarMonth = 0;
        timeCalendarYear++;
    }

    await loadTimeCalendarRecords();
}

window.refreshTimeCalendarLanguage = function () {
    const modal = document.getElementById("timeCalendarModal");

    if (modal && modal.style.display === "flex") {
        renderTimeCalendar();
    }

    if (timeEditState) {
        const dateElement = document.getElementById("timeEditDate");
        if (dateElement) {
            dateElement.textContent = new Intl.DateTimeFormat(getCalendarLocale(), {
                day: "2-digit",
                month: "2-digit",
                year: "numeric"
            }).format(new Date(
                timeEditState.year,
                timeEditState.month,
                timeEditState.day
            ));
        }
    }
};

window.calculateWorkedMilliseconds = calculateWorkedMilliseconds;
window.formatCalendarHours = formatCalendarHours;
window.getCalendarLocale = getCalendarLocale;
window.openTimeCalendar = openTimeCalendar;
window.openMyTimeCalendar = openMyTimeCalendar;
window.closeTimeCalendar = closeTimeCalendar;
window.changeTimeCalendarMonth = changeTimeCalendarMonth;
window.openWorktimeEditForDay = openWorktimeEditForDay;
window.closeWorktimeEdit = closeWorktimeEdit;
window.saveWorktimeEdit = saveWorktimeEdit;
