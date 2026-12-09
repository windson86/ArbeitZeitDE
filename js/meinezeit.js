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
let timeCalendarLoadVersion = 0;
let timeCalendarCanEdit = false;
let timeCalendarEditContext = "personal";
let timeCalendarUserData = null;
let timeEditState = null;

const TIME_LONG_PRESS_MS = 600;
const TIME_LONG_PRESS_MOVE_PX = 12;
const CALENDAR_QUARTER_HOUR_MS = 15 * 60 * 1000;

function getCalendarLocale() {
    if (window.currentLanguage === "hr") return "hr-HR";
    if (window.currentLanguage === "en") return "en-GB";
    return "de-DE";
}

function formatCalendarHours(milliseconds, maximumFractionDigits = 1) {
    const hours = milliseconds / 3600000;

    return new Intl.NumberFormat(getCalendarLocale(), {
        minimumFractionDigits: 0,
        maximumFractionDigits
    }).format(hours);
}

function formatCalendarDayHours(milliseconds) {
    const quarters = Math.round(milliseconds / CALENDAR_QUARTER_HOUR_MS);
    return (quarters / 4).toFixed(2);
}

function getCalendarWeeks(year, month) {
    const first = new Date(year, month, 1);
    const last = new Date(year, month + 1, 0);
    const offset = (first.getDay() + 6) % 7;
    const weekCount = Math.ceil((offset + last.getDate()) / 7);

    return Array.from({ length: weekCount }, (_, week) =>
        Array.from({ length: 7 }, (_, weekday) =>
            new Date(year, month, 1 - offset + week * 7 + weekday)
        )
    );
}

function getIsoWeekNumber(monday) {
    const thursday = new Date(Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate() + 3));
    const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1);
    return Math.floor((thursday.getTime() - yearStart) / (7 * 86400000)) + 1;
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
    let paidPause = false;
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
                paidPause = record.pauseKind === "paidLunch";
            }
            return;
        }

        if (record.type === "ENDE_PAUSE") {
            if (sessionStart !== null && pauseStart !== null) {
                if (!paidPause) pausedMilliseconds += Math.max(0, timestamp - pauseStart);
                pauseStart = null;
            }
            return;
        }

        if (record.type === "STOP" && sessionStart !== null) {
            let sessionPaused = pausedMilliseconds;

            if (pauseStart !== null && !paidPause) {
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

        if (pauseStart !== null && !paidPause) {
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

    const weekHeading = document.createElement("div");
    weekHeading.className = "time-calendar-weekday time-calendar-week-heading";
    weekHeading.textContent = "KW";
    grid.appendChild(weekHeading);

    let monthTotal = 0;
    let daysWithTime = 0;
    const now = new Date();

    for (const week of getCalendarWeeks(timeCalendarYear, timeCalendarMonth)) {
        let weekTotal = 0;
        for (const date of week) {
            const day = date.getDate();
            const month = date.getMonth();
            const year = date.getFullYear();
            const isCurrentMonth = month === timeCalendarMonth;
            const cell = document.createElement("div");
            cell.className = "time-calendar-day";
            if (!isCurrentMonth) cell.classList.add("outside-month");
            if (isCurrentMonth && date.toDateString() === now.toDateString()) cell.classList.add("today");

            const number = document.createElement("span");
            number.className = "time-calendar-day-number";
            number.textContent = day;
            cell.appendChild(number);

            const worked = calculateWorkedMilliseconds(timeCalendarRecords, year, month, day);
            if (worked > 0) {
                const hours = document.createElement("span");
                hours.className = "time-calendar-day-hours";
                hours.textContent = formatCalendarDayHours(worked);
                hours.setAttribute("aria-label", `${hours.textContent} h`);
                cell.appendChild(hours);

                weekTotal += worked;
                if (isCurrentMonth) {
                    monthTotal += worked;
                    daysWithTime++;
                }
            }

            if (isCurrentMonth) attachDayInteraction(cell, day);
            grid.appendChild(cell);
        }

        const summary = document.createElement("div");
        summary.className = "time-calendar-week";
        const number = document.createElement("span");
        number.className = "time-calendar-week-number";
        number.textContent = String(getIsoWeekNumber(week[0]));
        const hours = document.createElement("span");
        hours.className = "time-calendar-week-hours";
        hours.textContent = `${formatCalendarHours(weekTotal, 2)} h`;
        summary.append(number, hours);
        grid.appendChild(summary);
    }

    totalLabel.textContent = `${t("calendarTotalLabel")}: ${formatCalendarHours(monthTotal, 2)} h`;

    if (daysWithTime === 0) {
        message.textContent = t("calendarNoData");
    }
}

async function loadTimeCalendarRecords() {
    const message = document.getElementById("timeCalendarMessage");
    if (message) message.textContent = t("calendarLoading");

    const version = ++timeCalendarLoadVersion;
    const uid = timeCalendarUserId;
    const weeks = getCalendarWeeks(timeCalendarYear, timeCalendarMonth);
    const months = new Map(weeks.flat().map(date => [
        `${date.getFullYear()}-${date.getMonth()}`,
        date
    ]));

    try {
        const records = await Promise.all([...months.values()].map(date =>
            window.WorktimeStore.getMonth(uid, date.getFullYear(), date.getMonth())
        ));
        if (version !== timeCalendarLoadVersion) return;
        timeCalendarRecords = records.flat();
        renderTimeCalendar();
    } catch (error) {
        if (version !== timeCalendarLoadVersion) return;
        console.error("Greška pri učitavanju MEINE ZEIT kalendara:", error);
        timeCalendarRecords = [];
        renderTimeCalendar();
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

    if (currentUser.uid !== timeCalendarUserId || window.mobileCompanySession) return false;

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
            t("memoryButton"),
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
            t("memoryButton"),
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
