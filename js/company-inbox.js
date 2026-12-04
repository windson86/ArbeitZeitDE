(() => {
    const panel = document.getElementById("companyInboxModule");
    const content = document.getElementById("companyInboxContent");
    const create = (tag, key) => {
        const element = document.createElement(tag);
        return key ? localizeText(element, key) : element;
    };
    let version = 0;
    let selectedCompany;

    function select(label, options) {
        const wrapper = create("label");
        const field = create("select");
        for (const [value, name] of options) field.add(new Option(name, value));
        wrapper.append(create("span", label), field);
        return { wrapper, field };
    }

    function button(label, action) {
        const control = create("button", label);
        control.type = "button";
        control.className = "demo-project-button";
        control.addEventListener("click", action);
        return control;
    }

    window.closeCompanyInbox = function () {
        version++;
        panel.style.display = "none";
        content.replaceChildren();
    };

    window.openCompanyInbox = async function () {
        const uid = window.currentUser?.uid;
        if (!uid) return;
        const request = ++version;
        const current = () => request === version && uid === window.currentUser?.uid;
        const role = window.currentUserRole;
        const mobile = window.mobileCompanySession;
        const companySession = window.demoCompanySession;
        const companyPath = window.companyInboxRequest;
        const canSend = role === "programer" || (role === "direktor" && companySession &&
            !document.documentElement.classList.contains("ea-access-only"));
        const identity = mobile?.employeeId || companySession?.employeeId;
        panel.style.display = "flex";
        window.webWorkspaceState?.remember("inbox");
        const close = button("inboxClose", window.closeCompanyInbox);
        close.hidden = panel.parentElement.id === "webWorkspace";
        const wrapper = create("div");
        content.replaceChildren(close, wrapper);
        wrapper.replaceChildren(create("p", "demoDataLoading"));

        try {
            const companies = await window.loadAccessOverviewCompanies();
            if (!current()) return;
            const options = Object.entries(companies);
            if (!options.length) throw new Error("Missing inbox company.");
            const companyPick = select("demoLabelCompany", options);
            const rememberedCompany = window.webWorkspaceState?.get("inbox").companyId || selectedCompany;
            if (Object.hasOwn(companies, rememberedCompany)) companyPick.field.value = rememberedCompany;
            const body = create("div");
            wrapper.replaceChildren(...(role === "programer" ? [companyPick.wrapper] : []), body);
            let loadVersion = 0;
            async function showCompany() {
                const companyId = companyPick.field.value;
                selectedCompany = companyId;
                window.webWorkspaceState?.remember("inbox", { companyId }, false);
                const view = ++loadVersion;
                const visible = () => current() && view === loadVersion;
                const inbox = (path, value) => companyPath(companyId, path, value);
                body.replaceChildren(create("p", "demoDataLoading"));
                try {
                    const policy = await window.loadCompanyAccessPolicy(companyId);
                    const canReview = role === "programer" || Boolean(companySession && window.companyAccessAllows(policy, role, "approveHours"));
                    const [notices, receipts, ownDocuments, corrections, employees] = await Promise.all([
                        inbox("notices"),
                        inbox(`noticeReceipts/${encodeURIComponent(uid)}`),
                        identity ? inbox(`documents/${encodeURIComponent(identity)}`) : null,
                        canReview ? inbox("corrections") : null,
                        canSend ? window.loadCompanyInboxRecipients(companyId) : null
                    ]);
                    if (!visible()) return;
                    const status = create("p");
                    status.setAttribute("role", "status");
                    const tabOptions = [["notices", t("inboxNotices")], ["documents", t("inboxDocuments")]];
                    if (canReview) tabOptions.push(["corrections", t("inboxCorrections")]);
                    const tabs = select("inboxCategory", tabOptions);
                    const list = create("ul");
                    list.className = "company-inbox-list";
                    const viewContent = create("div");
                    body.replaceChildren(tabs.wrapper, status, viewContent);
                    const action = (label, path, value, after) => button(label, async event => {
                        const control = event.currentTarget;
                        control.disabled = true;
                        try {
                            await inbox(path, value);
                            if (visible()) {
                                after();
                                renderRows();
                            }
                        } catch (error) {
                            if (visible()) localizeText(status, "inboxSaveError");
                            console.error("Save inbox action:", error);
                        } finally {
                            control.disabled = false;
                        }
                    });

                    const received = receipts || {};
                    let documents = ownDocuments;
                    let documentVersion = 0;
                    const recipients = select("demoLabelEmployee", [["", "—"], ...Object.entries(employees || {})
                        .map(([id, employee]) => [id, employee.displayName]).sort((a, b) => a[1].localeCompare(b[1], window.currentLanguage))]);
                    async function readDocuments() {
                        const recipient = recipients.field.value;
                        const requestId = ++documentVersion;
                        try {
                            const rows = recipient ? await inbox(`documents/${encodeURIComponent(recipient)}`) : null;
                            if (!visible() || requestId !== documentVersion) return;
                            documents = rows;
                            renderRows();
                        } catch (error) {
                            if (visible()) localizeText(status, "inboxLoadError");
                            console.error("Load recipient documents:", error);
                        }
                    }
                    recipients.field.addEventListener("change", readDocuments);
                    function renderRows() {
                        const kind = tabs.field.value;
                        const rows = kind === "notices" ? notices : kind === "documents" ? documents : corrections;
                        list.replaceChildren();
                        for (const [id, row] of Object.entries(rows || {}).sort(([, a], [, b]) => b.createdAt - a.createdAt)) {
                            const item = create("li");
                            const title = create("strong");
                            title.textContent = row.title;
                            const text = create("p");
                            text.textContent = row.text;
                            const date = create("small");
                            date.textContent = new Intl.DateTimeFormat(window.currentLanguage, { dateStyle: "medium", timeStyle: "short" }).format(row.createdAt);
                            item.append(title, text, date);
                            const actions = create("div");
                            actions.className = "demo-employee-actions";
                            if (kind === "notices") {
                                if (received[id]) actions.append(create("span", "inboxRead"));
                                else actions.append(action("inboxMarkRead", `noticeReceipts/${encodeURIComponent(uid)}/${id}`, true, () => { received[id] = true; }));
                            }
                            if (kind === "documents") {
                                if (typeof row.url === "string" && row.url.startsWith("https://")) {
                                    const link = create("a", "inboxOpenDocument");
                                    link.href = row.url;
                                    link.target = "_blank";
                                    link.rel = "noopener noreferrer";
                                    actions.append(link);
                                    window.bindRowOpen(item, link);
                                }
                                const label = row.accepted ? "inboxDocumentAccepted" : "inboxAcceptDocument";
                                actions.append(row.accepted || !identity ? create("span", row.accepted ? label : "inboxPending")
                                    : action(label, `documents/${encodeURIComponent(identity)}/${id}/accepted`, { ".sv": "timestamp" }, () => { row.accepted = true; }));
                            }
                            if (kind === "corrections") {
                                actions.append(create("span", row.decision === "approved" ? "inboxApproved" :
                                    row.decision === "returned" ? "inboxReturned" : "inboxPending"));
                                if (!row.decision && row.senderId !== uid) {
                                    for (const [decision, label] of [["approved", "inboxApprove"], ["returned", "inboxReturn"]]) {
                                        actions.append(action(label, `corrections/${id}/decision`, decision, () => { row.decision = decision; }));
                                    }
                                }
                            }
                            item.append(actions);
                            list.append(item);
                        }
                        viewContent.replaceChildren(...(list.childElementCount ? [list] : [create("p", "inboxEmpty")]));
                        if (canSend && kind !== "corrections") {
                            const sendingDocument = kind === "documents";
                            recipients.wrapper.hidden = !sendingDocument;
                            urlLabel.hidden = !sendingDocument;
                            urlInput.disabled = !sendingDocument;
                            urlInput.required = sendingDocument;
                            localizeText(send, sendingDocument ? "inboxSendDocument" : "inboxPublish");
                            viewContent.prepend(noticeForm);
                        }
                    }

                    const noticeForm = create("form");
                    noticeForm.className = "company-week-form";
                    const titleInput = create("input");
                    titleInput.required = true;
                    titleInput.maxLength = 100;
                    const textInput = create("textarea");
                    textInput.required = true;
                    textInput.maxLength = 1000;
                    for (const [key, field] of [["inboxSubject", titleInput], ["inboxMessage", textInput]]) {
                        const label = create("label");
                        label.append(create("span", key), field);
                        noticeForm.append(label);
                    }
                    const urlLabel = create("label");
                    const urlInput = create("input");
                    urlInput.type = "url";
                    urlInput.maxLength = 1000;
                    urlLabel.append(create("span", "inboxDocumentUrl"), urlInput);
                    noticeForm.prepend(recipients.wrapper);
                    noticeForm.append(urlLabel);
                    const send = create("button", "inboxPublish");
                    send.type = "submit";
                    send.className = "demo-project-button";
                    noticeForm.append(send);
                    noticeForm.addEventListener("submit", async event => {
                        event.preventDefault();
                        const title = titleInput.value.trim();
                        const text = textInput.value.trim();
                        if (!title || !text || send.disabled) return;
                        const isDocument = tabs.field.value === "documents";
                        const recipient = recipients.field.value;
                        const url = urlInput.value.trim();
                        if (isDocument && (!recipient || !url.startsWith("https://"))) {
                            localizeText(status, "inboxDocumentInput");
                            return;
                        }
                        send.disabled = true;
                        try {
                            const id = crypto.randomUUID();
                            await inbox(isDocument ? `documents/${encodeURIComponent(recipient)}/${id}` : `notices/${id}`, {
                                title, text, senderId: uid, createdAt: { ".sv": "timestamp" },
                                ...(isDocument ? { url } : {})
                            });
                            if (visible() && isDocument) {
                                titleInput.value = "";
                                textInput.value = "";
                                urlInput.value = "";
                                await readDocuments();
                            } else if (visible()) await showCompany();
                        } catch (error) {
                            if (visible()) localizeText(status, "inboxSaveError");
                            console.error("Publish inbox notice:", error);
                        } finally {
                            send.disabled = false;
                        }
                    });
                    tabs.field.addEventListener("change", renderRows);
                    renderRows();
                } catch (error) {
                    if (visible()) body.replaceChildren(create("p", "inboxLoadError"));
                    console.error("Load company inbox:", error);
                }
            }
            companyPick.field.addEventListener("change", showCompany);
            await showCompany();
        } catch (error) {
            if (current()) wrapper.replaceChildren(create("p", "inboxLoadError"));
            console.error("Open company inbox:", error);
        }
    };
})();
