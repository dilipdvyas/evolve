import { DataService } from "../services/data-service.js";

const PAGE_SELECTOR = "[data-projects-page='true']";

const formatDateLabel = (value) => {

    if (!value) {
        return "NA";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return String(value);
    }

    return date.toLocaleDateString("en-GB", {
        month: "short",
        year: "numeric"
    });

};

const normalize = (value) => String(value || "").trim();

const getMonthIndex = (date) => date.getFullYear() * 12 + date.getMonth();

const formatMonthYear = (monthIndex) => {

    const year = Math.floor(monthIndex / 12);
    const month = ((monthIndex % 12) + 12) % 12;
    const date = new Date(year, month, 1);

    return date.toLocaleDateString("en-GB", {
        month: "short",
        year: "numeric"
    });

};

const getProjectStartIndex = (project) => {

    const date = new Date(project.from);

    return Number.isNaN(date.getTime()) ? null : getMonthIndex(date);

};

const getProjectEndIndex = (project, todayIndex) => {

    const raw = normalize(project.to).toLowerCase();

    if (!raw || raw === "till-date") {
        return todayIndex;
    }

    const date = new Date(project.to);

    return Number.isNaN(date.getTime()) ? todayIndex : getMonthIndex(date);

};

const isMajorProject = (project) => {

    const value = parseFloat(project.srNo);

    return !Number.isNaN(value) && Math.abs(value - Math.round(value)) < 1e-9;

};

const sortBySrNoDescending = (projects) => [...projects].sort(
    (a, b) => parseFloat(b.srNo) - parseFloat(a.srNo)
);

const toSafeId = (value) => normalize(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "all";

const getUniqueValuesByRecency = (items, mapValue) => {

    const seen = new Set();
    const values = [];

    items.forEach((item) => {

        const mapped = mapValue(item);
        const entries = Array.isArray(mapped) ? mapped : [mapped];

        entries.forEach((entry) => {

            const value = normalize(entry);

            if (value && !seen.has(value)) {
                seen.add(value);
                values.push(value);
            }

        });

    });

    return values;

};

const createProjectCard = (project) => {

    const technologies = Array.isArray(project.technology) ? project.technology : [];
    const hasLink = project.link && project.link.trim();
    const cardTag = hasLink ? `a` : `article`;
    const cardAttrs = hasLink
        ? `class="project-card project-card--linked" href="${project.link}" aria-label="Read more about ${project.projectName}"`
        : `class="project-card"`;

    return `
<${cardTag} ${cardAttrs}>

    <div class="project-card-head">

        <span class="project-sr">${project.srNo || "-"}</span>

        <span class="project-time">${formatDateLabel(project.from)} - ${formatDateLabel(project.to)}</span>

    </div>

    <h3>${project.projectName || "Untitled Project"}</h3>

    <p class="project-company">${project.organization || "Unknown Organization"}</p>

    <p class="project-domain">${project.domain || "Domain Not Specified"}</p>

    <div class="project-tech-wrap">
        ${technologies.length > 0
            ? technologies.map((tech) => `<span class="project-tech">${tech}</span>`).join("")
            : '<span class="project-tech">Legacy Stack</span>'}
    </div>

</${cardTag}>
    `;

};

const filterProjects = (projects, state, todayIndex) => {

    return projects.filter((project) => {

        const matchesCompany = state.company === "all"
            ? true
            : normalize(project.organization) === state.company;

        if (!matchesCompany) {
            return false;
        }

        if (state.technology !== "all") {

            const stack = Array.isArray(project.technology)
                ? project.technology.map((item) => normalize(item).toLowerCase())
                : [];

            if (!stack.includes(state.technology.toLowerCase())) {
                return false;
            }

        }

        if (state.time) {

            const startIndex = getProjectStartIndex(project);
            const endIndex = getProjectEndIndex(project, todayIndex);

            if (startIndex === null || endIndex < state.time.start || startIndex > state.time.end) {
                return false;
            }

        }

        return true;

    });

};

const buildFilterButtons = (values, activeValue, group) => {

    const buttons = [`
        <button class="project-filter-btn ${activeValue === "all" ? "is-active" : ""}" type="button" data-filter-group="${group}" data-filter-value="all" aria-pressed="${activeValue === "all"}">
            All
        </button>
    `];

    values.forEach((value) => {

        const normalizedValue = normalize(value);
        const isActive = activeValue === normalizedValue;

        buttons.push(`
            <button class="project-filter-btn ${isActive ? "is-active" : ""}" type="button" data-filter-group="${group}" data-filter-value="${normalizedValue}" aria-pressed="${isActive}" id="${group}-${toSafeId(normalizedValue)}">
                ${normalizedValue}
            </button>
        `);

    });

    return buttons.join("");

};

const initCursorSpotlight = (section) => {

    if (!window.matchMedia("(pointer:fine)").matches) {
        return;
    }

    let frameId = null;
    let lastX = 0;
    let lastY = 0;

    const apply = () => {

        section.style.setProperty("--cursor-x", `${lastX}px`);
        section.style.setProperty("--cursor-y", `${lastY}px`);
        frameId = null;

    };

    section.addEventListener("mousemove", (event) => {

        const bounds = section.getBoundingClientRect();
        lastX = event.clientX - bounds.left;
        lastY = event.clientY - bounds.top;

        if (frameId) {
            return;
        }

        frameId = window.requestAnimationFrame(apply);

    });

    section.addEventListener("mouseenter", () => {
        section.classList.add("is-pointer-active");
    });

    section.addEventListener("mouseleave", () => {
        section.classList.remove("is-pointer-active");
    });

};

export const initProjectsGallery = async () => {

    const page = document.querySelector(PAGE_SELECTOR);

    if (!page) {
        return;
    }

    const companyTarget = page.querySelector("[data-filter-target='company']");
    const technologyTarget = page.querySelector("[data-filter-target='technology']");
    const countTarget = page.querySelector("[data-projects-count]");
    const listTarget = page.querySelector("[data-projects-list]");
    const filterTabs = Array.from(page.querySelectorAll("[data-filter-tab]"));
    const filterPanels = Array.from(page.querySelectorAll("[data-filter-panel]"));
    const timeStartInput = page.querySelector("[data-time-input='start']");
    const timeEndInput = page.querySelector("[data-time-input='end']");
    const timeRangeFill = page.querySelector("[data-time-range-fill]");
    const timeStartLabel = page.querySelector("[data-time-label='start']");
    const timeEndLabel = page.querySelector("[data-time-label='end']");
    const timeReset = page.querySelector("[data-time-reset]");

    if (!companyTarget || !technologyTarget || !countTarget || !listTarget) {
        return;
    }

    const activateFilterTab = (tabName) => {

        filterTabs.forEach((tab) => {

            const isActive = tab.getAttribute("data-filter-tab") === tabName;

            tab.classList.toggle("is-active", isActive);
            tab.setAttribute("aria-selected", String(isActive));

        });

        filterPanels.forEach((panel) => {

            const isActive = panel.getAttribute("data-filter-panel") === tabName;

            panel.hidden = !isActive;

        });

    };

    filterTabs.forEach((tab) => {

        tab.addEventListener("click", () => {
            activateFilterTab(tab.getAttribute("data-filter-tab"));
        });

    });

    const payload = await DataService.load("projects");
    const allProjects = Array.isArray(payload?.projects) ? payload.projects : [];
    const projects = sortBySrNoDescending(allProjects.filter(isMajorProject));

    const companies = getUniqueValuesByRecency(projects, (project) => project.organization);
    const technologies = getUniqueValuesByRecency(projects, (project) => project.technology || []);

    const todayIndex = getMonthIndex(new Date());

    const startIndexes = projects
        .map(getProjectStartIndex)
        .filter((value) => value !== null);

    const endIndexes = projects.map((project) => getProjectEndIndex(project, todayIndex));

    const timeDomain = {
        min: startIndexes.length > 0 ? Math.min(...startIndexes) : todayIndex,
        max: Math.max(todayIndex, ...endIndexes)
    };

    const hasTimeSlider = timeStartInput && timeEndInput && timeRangeFill && timeStartLabel && timeEndLabel;

    const state = {
        company: "all",
        technology: "all",
        time: { start: timeDomain.min, end: timeDomain.max }
    };

    const isTimeFilterActive = () => state.time.start !== timeDomain.min || state.time.end !== timeDomain.max;

    const updateTimeSliderUI = () => {

        if (!hasTimeSlider) {
            return;
        }

        timeStartInput.min = String(timeDomain.min);
        timeStartInput.max = String(timeDomain.max);
        timeStartInput.value = String(state.time.start);

        timeEndInput.min = String(timeDomain.min);
        timeEndInput.max = String(timeDomain.max);
        timeEndInput.value = String(state.time.end);

        timeStartLabel.textContent = formatMonthYear(state.time.start);
        timeEndLabel.textContent = formatMonthYear(state.time.end);

        const span = timeDomain.max - timeDomain.min || 1;
        const startPct = ((state.time.start - timeDomain.min) / span) * 100;
        const endPct = ((state.time.end - timeDomain.min) / span) * 100;

        timeRangeFill.style.left = `${startPct}%`;
        timeRangeFill.style.right = `${100 - endPct}%`;

        const clampLabelPosition = (percent) => Math.min(94, Math.max(6, percent));

        timeStartLabel.style.left = `${clampLabelPosition(startPct)}%`;
        timeEndLabel.style.left = `${clampLabelPosition(endPct)}%`;

    };

    const render = () => {

        companyTarget.innerHTML = buildFilterButtons(companies, state.company, "company");
        technologyTarget.innerHTML = buildFilterButtons(technologies, state.technology, "technology");
        updateTimeSliderUI();

        filterTabs.forEach((tab) => {

            const tabName = tab.getAttribute("data-filter-tab");
            const isActive = tabName === "time" ? isTimeFilterActive() : state[tabName] !== "all";

            tab.classList.toggle("has-active-filter", isActive);

        });

        const visible = filterProjects(projects, state, todayIndex);

        countTarget.textContent = `${visible.length} ${visible.length === 1 ? "project" : "projects"}`;

        if (visible.length === 0) {

            listTarget.innerHTML = `
                <article class="project-empty">
                    <h3>No projects match this filter combination.</h3>
                    <p>Try selecting All in Company or Technology, or widening the Time range, to broaden the results.</p>
                </article>
            `;

            return;
        }

        listTarget.innerHTML = visible.map(createProjectCard).join("");

    };

    page.addEventListener("click", (event) => {

        const button = event.target.closest(".project-filter-btn");

        if (!button) {
            return;
        }

        const group = button.getAttribute("data-filter-group");
        const value = normalize(button.getAttribute("data-filter-value"));

        if (group === "company") {
            state.company = value || "all";

            if (state.technology !== "all" && filterProjects(projects, state, todayIndex).length === 0) {
                state.technology = "all";
            }

            if (isTimeFilterActive() && filterProjects(projects, state, todayIndex).length === 0) {
                state.time = { start: timeDomain.min, end: timeDomain.max };
            }
        }

        if (group === "technology") {
            state.technology = value || "all";

            if (state.company !== "all" && filterProjects(projects, state, todayIndex).length === 0) {
                state.company = "all";
            }

            if (isTimeFilterActive() && filterProjects(projects, state, todayIndex).length === 0) {
                state.time = { start: timeDomain.min, end: timeDomain.max };
            }
        }

        render();

    });

    if (hasTimeSlider) {

        const bringToFront = (activeInput, otherInput) => {
            activeInput.style.zIndex = "2";
            otherInput.style.zIndex = "1";
        };

        timeStartInput.addEventListener("pointerdown", () => bringToFront(timeStartInput, timeEndInput));
        timeEndInput.addEventListener("pointerdown", () => bringToFront(timeEndInput, timeStartInput));

        const handleTimeInput = () => {

            const start = Math.min(Number(timeStartInput.value), Number(timeEndInput.value));
            const end = Math.max(Number(timeStartInput.value), Number(timeEndInput.value));

            state.time = { start, end };

            if (filterProjects(projects, state, todayIndex).length === 0) {

                if (state.company !== "all") {
                    state.company = "all";
                }

                if (state.technology !== "all") {
                    state.technology = "all";
                }

            }

            render();

        };

        timeStartInput.addEventListener("input", handleTimeInput);
        timeEndInput.addEventListener("input", handleTimeInput);

    }

    if (timeReset) {

        timeReset.addEventListener("click", () => {
            state.time = { start: timeDomain.min, end: timeDomain.max };
            render();
        });

    }

    initCursorSpotlight(page);
    render();

};
