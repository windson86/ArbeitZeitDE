// Interactive planning preview. All periods stay in memory while this view is open.
(() => {
    "use strict";
    const DAY = 86400000;
    const dayNumber = value => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;
        const time = Date.parse(value + "T00:00:00Z");
        return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time / DAY : null;
    };
    const date = day => new Date(day * DAY);
    const monthStart = (day, offset = 0) => {
        const d = date(day);
        return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1) / DAY;
    };
    const today = () => Math.floor(Date.now() / DAY);
    const el = (tag, text, className) => {
        const item = document.createElement(tag);
        if (text) item.textContent = text;
        if (className) item.className = className;
        return item;
    };
    const dayKeys = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const weekStart = day => day - (date(day).getUTCDay() + 6) % 7;

    window.renderProjectCalendar = function (container, project, people, close) {
        const first = dayNumber(project.plannedStart);
        const last = dayNumber(project.plannedEnd);
        const min = first ?? -Infinity;
        const max = last ?? Infinity;
        const workDays = project.schedule?.enabled && project.schedule.workDays
            ? dayKeys.filter(key => project.schedule.workDays[key] === true)
            : dayKeys.slice(1, 6);
        const isWorkDay = day => workDays.includes(dayKeys[date(day).getUTCDay()]);
        function seek(day, direction) {
            day = Math.max(min, Math.min(max, day));
            for (let i = 0; i < 7; i++, day += direction) {
                if (day < min || day > max) break;
                if (isWorkDay(day)) return day;
            }
            return null;
        }
        const anchor = first ?? (last !== null && last < today() ? last : today());
        const mobileQuery = window.matchMedia("(max-width: 760px)");
        let mobile = mobileQuery.matches;
        let month = mobile ? weekStart(anchor) : monthStart(anchor);
        const cellWidth = () => mobile ? Math.max(24, Math.min(42, Math.floor((scroll.clientWidth - 88) / 7))) : 36;
        const initial = new Map(people.map(({ id }, index) => {
            const start = seek(Math.min(max, anchor + index % 4), 1) ?? seek(anchor, -1);
            const end = start === null ? null : seek(Math.min(max, start + 6 + index % 5), -1);
            return [id, start === null || end === null ? null : { start, end }];
        }));
        const periods = new Map([...initial].map(([id, value]) => [id, value && { ...value }]));
        const root = el("section", null, "project-calendar");
        const toolbar = el("div", null, "project-calendar-toolbar");
        const back = el("button", t("demoBackToProjects"), "demo-project-button");
        back.type = "button";
        back.addEventListener("click", close);
        const heading = el("h3", t("projectCalendarOpen") + " · " + project.name);
        const hint = el("p", t("projectCalendarHint"));
        const controls = el("div", null, "project-calendar-toolbar");
        const prev = el("button", "‹", "demo-project-button");
        const next = el("button", "›", "demo-project-button");
        prev.type = next.type = "button";
        prev.setAttribute("aria-label", t("projectCalendarPrevious"));
        next.setAttribute("aria-label", t("projectCalendarNext"));
        const range = el("strong");
        const reset = el("button", t("projectCalendarReset"), "demo-project-button");
        reset.type = "button";
        const scroll = el("div", null, "project-calendar-scroll");
        const status = el("p", "", "project-calendar-status");
        status.setAttribute("role", "status");
        toolbar.append(back, heading);
        controls.append(prev, range, next, reset);
        root.append(toolbar, hint, controls, scroll, status);
        container.replaceChildren(root);
        const format = (day, options) => new Intl.DateTimeFormat(window.languageLocale(), {
            ...options, timeZone: "UTC"
        }).format(date(day));
        const iso = day => date(day).toISOString().slice(0, 10);
        let painters = new Map();
        let drag = null;
        let frame = 0;
        function adjust(original, edge, delta) {
            let start = original.start, end = original.end;
            if (edge === "start") start = seek(Math.min(end, start + delta), delta < 0 ? -1 : 1) ?? start;
            else if (edge === "end") end = seek(Math.max(start, end + delta), delta < 0 ? -1 : 1) ?? end;
            else {
                delta = Math.max(min - start, Math.min(max - end, delta));
                start = seek(start + delta, delta < 0 ? -1 : 1) ?? start;
                end = seek(end + delta, delta < 0 ? -1 : 1) ?? end;
            }
            if (start > end || start < min || end > max) return original;
            return { start, end };
        }
        function editDates(id) {
            const period = periods.get(id);
            if (!period) return;
            const dialog = el("dialog", null, "project-calendar-dialog");
            const form = el("form");
            form.append(el("h3", t("projectCalendarEdit")));
            const inputs = {};
            for (const edge of ["start", "end"]) {
                const label = el("label", t(edge === "start" ? "projectCalendarStart" : "projectCalendarEnd"));
                const input = el("input");
                input.type = "date";
                input.required = true;
                input.value = iso(period[edge]);
                if (first !== null) input.min = iso(first);
                if (last !== null) input.max = iso(last);
                label.append(input);
                inputs[edge] = input;
                form.append(label);
            }
            const error = el("p");
            error.setAttribute("role", "alert");
            const apply = el("button", t("projectCalendarApply"), "demo-project-button");
            apply.type = "submit";
            const cancel = el("button", t("projectCalendarCancel"), "demo-project-button");
            cancel.type = "button";
            cancel.addEventListener("click", () => dialog.close());
            form.append(error, apply, cancel);
            form.addEventListener("submit", event => {
                event.preventDefault();
                const start = dayNumber(inputs.start.value), end = dayNumber(inputs.end.value);
                if (start === null || end === null || start > end || start < min || end > max ||
                    !isWorkDay(start) || !isWorkDay(end)) {
                    error.textContent = t("projectCalendarInvalid");
                    return;
                }
                periods.set(id, { start, end });
                dialog.close();
                render();
            });
            dialog.append(form);
            root.append(dialog);
            dialog.addEventListener("close", () => dialog.remove(), { once: true });
            dialog.showModal();
        }
        function render() {
            painters = new Map();
            const endMonth = mobile ? month + 7 : monthStart(month, 2);
            const count = endMonth - month;
            const rangeFormat = mobile ? { day: "numeric", month: "short", year: "numeric" } : { month: "long", year: "numeric" };
            range.textContent = format(month, rangeFormat) + " – " + format(endMonth - 1, rangeFormat);
            prev.disabled = first !== null && month <= (mobile ? weekStart(first) : monthStart(first));
            if (mobile) next.disabled = last !== null && month + 7 > last;
            else next.disabled = last !== null && endMonth > last;
            const grid = el("div", null, "project-calendar-grid");
            grid.style.setProperty("--days", count);
            grid.style.setProperty("--cell", cellWidth() + "px");
            const header = el("div", null, "project-calendar-row project-calendar-head");
            header.append(el("strong", t("companyEmployeesButton"), "project-calendar-name"));
            const dates = el("div", null, "project-calendar-dates");
            for (let day = month; day < endMonth; day++) {
                const cell = el("span", format(day, { day: "numeric" }));
                cell.title = format(day, { dateStyle: "full" });
                if (!isWorkDay(day) || day < min || day > max) cell.className = "is-off";
                dates.append(cell);
            }
            header.append(dates);
            grid.append(header);
            for (const person of people) {
                const row = el("div", null, "project-calendar-row");
                row.append(el("strong", person.name, "project-calendar-name"));
                const track = el("div", null, "project-calendar-track");
                for (let day = month; day < endMonth; day++) {
                    const cell = el("span");
                    if (!isWorkDay(day) || day < min || day > max) cell.className = "is-off";
                    track.append(cell);
                }
                const bar = el("div", null, "project-calendar-bar");
                const left = el("button", "‹", "project-calendar-handle");
                const right = el("button", "›", "project-calendar-handle");
                left.type = right.type = "button";
                left.dataset.edge = "start";
                right.dataset.edge = "end";
                left.setAttribute("aria-label", t("projectCalendarStart"));
                right.setAttribute("aria-label", t("projectCalendarEnd"));
                const caption = el("span");
                bar.tabIndex = 0;
                bar.append(left, caption, right);
                track.append(bar);
                function paint() {
                    const period = periods.get(person.id);
                    const a = period && Math.max(month, period.start);
                    const b = period && Math.min(endMonth - 1, period.end);
                    bar.hidden = !period || a > b;
                    if (bar.hidden) return;
                    bar.style.left = (a - month) * cellWidth() + "px";
                    bar.style.width = (b - a + 1) * cellWidth() + "px";
                    left.hidden = a !== period.start;
                    right.hidden = b !== period.end;
                    caption.textContent = format(period.start, { day: "numeric", month: "short" }) + " – " +
                        format(period.end, { day: "numeric", month: "short" });
                    bar.title = caption.textContent;
                }
                painters.set(person.id, paint);
                bar.addEventListener("pointerdown", event => {
                    if (event.button !== 0 || drag) return;
                    event.preventDefault();
                    drag = {
                        id: person.id, original: periods.get(person.id), pointer: event.pointerId,
                        edge: event.target.closest("[data-edge]")?.dataset.edge,
                        x: event.clientX, currentX: event.clientX, scroll: scroll.scrollLeft,
                        offset: 0, lastTurn: 0, moved: false
                    };
                    root.setPointerCapture(event.pointerId);
                    frame = requestAnimationFrame(autoScroll);
                });
                bar.addEventListener("keydown", event => {
                    if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        editDates(person.id);
                        return;
                    }
                    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
                    event.preventDefault();
                    periods.set(person.id, adjust(periods.get(person.id), event.target.dataset.edge,
                        event.key === "ArrowLeft" ? -1 : 1));
                    paint();
                });
                paint();
                row.append(track);
                grid.append(row);
            }
            scroll.replaceChildren(grid);
            status.textContent = people.length ? "" : t("projectCalendarNoPeople");
        }
        function turn(direction) {
            if (direction < 0 ? prev.disabled : next.disabled) return false;
            const old = month;
            month = mobile ? month + direction * 7 : monthStart(month, direction);
            if (drag) drag.offset += month - old;
            render();
            return true;
        }
        function updateDrag() {
            if (!drag) return;
            const delta = Math.round((drag.currentX - drag.x + scroll.scrollLeft - drag.scroll) / cellWidth()) + drag.offset;
            periods.set(drag.id, adjust(drag.original, drag.edge, delta));
            painters.get(drag.id)?.();
        }
        function autoScroll(time) {
            if (!drag) return;
            const bounds = scroll.getBoundingClientRect();
            const left = bounds.left + (mobile ? 88 : 150);
            const right = bounds.right;
            const direction = drag.currentX < left + 24 ? -1 : drag.currentX > right - 24 ? 1 : 0;
            if (direction && drag.moved) {
                if (mobile && time - drag.lastTurn > 850) {
                    if (turn(direction)) drag.lastTurn = time;
                } else if (!mobile) {
                    scroll.scrollLeft += direction * 8;
                }
                updateDrag();
            }
            frame = requestAnimationFrame(autoScroll);
        }
        root.addEventListener("pointermove", event => {
            if (!drag || event.pointerId !== drag.pointer) return;
            drag.currentX = event.clientX;
            if (Math.abs(drag.currentX - drag.x) > 5) drag.moved = true;
            updateDrag();
        });
        function endDrag(event, cancelled) {
            if (!drag || event.pointerId !== drag.pointer) return;
            const finished = drag;
            drag = null;
            cancelAnimationFrame(frame);
            if (cancelled) {
                periods.set(finished.id, finished.original);
                painters.get(finished.id)?.();
            } else if (!finished.moved && mobile) editDates(finished.id);
        }
        root.addEventListener("pointerup", event => endDrag(event, false));
        root.addEventListener("pointercancel", event => endDrag(event, true));
        let swipe = null;
        scroll.addEventListener("touchstart", event => {
            if (!mobile || event.target.closest(".project-calendar-bar")) return;
            swipe = { x: event.touches[0].clientX, y: event.touches[0].clientY };
        }, { passive: true });
        scroll.addEventListener("touchend", event => {
            if (!swipe) return;
            const dx = event.changedTouches[0].clientX - swipe.x;
            const dy = event.changedTouches[0].clientY - swipe.y;
            swipe = null;
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) turn(dx < 0 ? 1 : -1);
        }, { passive: true });
        scroll.addEventListener("touchcancel", () => { swipe = null; });
        prev.addEventListener("click", () => turn(-1));
        next.addEventListener("click", () => turn(1));
        function changeLayout(event) {
            if (!root.isConnected) {
                mobileQuery.removeEventListener("change", changeLayout);
                return;
            }
            mobile = event.matches;
            month = mobile ? weekStart(month) : monthStart(month);
            render();
        }
        mobileQuery.addEventListener("change", changeLayout);
        reset.addEventListener("click", () => {
            for (const [id, value] of initial) periods.set(id, value && { ...value });
            render();
        });
        render();
        back.focus();
    };
})();
