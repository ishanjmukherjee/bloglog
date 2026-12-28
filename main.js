const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY = 24 * 60 * 60 * 1000;
const MAX_TOOLTIP_TITLES = 4;
const TOOLTIP_GAP = 8;
const TOOLTIP_WINDOW_MARGIN = 16;

const yearLinks = document.querySelector(".years");
const countText = document.querySelector(".count");
const yearText = document.querySelector(".year");
const yearPicker = document.querySelector(".year-picker select");
const monthLabels = document.querySelector(".month-labels");
const cellsWrapper = document.querySelector(".cells-wrapper");
const cells = document.querySelector(".cells");
const tooltip = document.querySelector(".tooltip");
const log = document.querySelector(".log");
const logSections = document.querySelector(".log-sections");
const showMoreButton = document.querySelector(".show-more");

let allPosts;           // oldest first
let years;              // latest first
let currentYear;        // the default, which the URL leaves out
let year;               // the one on the page
let posts;              // that year's, oldest first
let weeks;              // one per cell
let selectedWeek = null;
let loggedPosts;        // posts already in the log
let earliestMonth;      // "Show more" looks for months before this one
let clickedCell = null; // the focused cell, if a mouse or tap focused it

// Data

// Fields may be quoted, since titles can contain commas and quotes.
function parseCsv(text) {
  const rows = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char;
      else if (text[i + 1] === '"') { row[row.length - 1] += char; i++; }
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") row.push("");
    else if (char === "\n") rows.push([""]);
    else if (char !== "\r") row[row.length - 1] += char;
  }
  const [header, ...records] = rows.filter(row => row.length > 1);
  return records.map(record => Object.fromEntries(header.map((name, i) => [name, record[i]])));
}

// The CSV holds Pacific Time calendar dates. Every Date is midnight UTC on such
// a day and is only read with getUTC*(), so the visitor's time zone never matters.
function parsePosts(csv) {
  return parseCsv(csv)
    .map(post => ({ ...post, date: new Date(post.date + "T00:00Z") }))
    .sort((a, b) => a.date - b.date);
}

// A week belongs to its Sunday's year, so every post is in exactly one year.
function sundayOf(date) {
  return new Date(date.getTime() + (7 - date.getUTCDay()) % 7 * DAY);
}

function yearOf(date) {
  return sundayOf(date).getUTCFullYear();
}

// The current day in Pacific Time.
function today() {
  return new Date(new Date().toLocaleDateString("sv-SE", { timeZone: "America/Los_Angeles" }) + "T00:00Z");
}

// Weeks run Monday to Sunday and sit in the column of their Sunday's month.
function makeWeeks() {
  const firstSunday = sundayOf(new Date(Date.UTC(year, 0, 1)));
  const lastDay = Date.UTC(year, 11, 31);
  const weekCount = Math.floor((lastDay - firstSunday) / (7 * DAY)) + 1;
  return Array.from({ length: weekCount }, (_, index) => {
    const sunday = new Date(firstSunday.getTime() + index * 7 * DAY);
    const monday = new Date(sunday - 6 * DAY);
    return {
      index,
      monday,
      sunday,
      month: sunday.getUTCMonth(),
      row: Math.floor((sunday.getUTCDate() - 1) / 7),
      urlKey: formatDay(sunday).toLowerCase().replace(" ", "-"),
      posts: posts.filter(post => post.date >= monday && post.date <= sunday),
    };
  });
}

// Formatting

// "Jun 13"
function formatDay(date) {
  return `${MONTHS[date.getUTCMonth()].slice(0, 3)} ${date.getUTCDate()}`;
}

// "May 31 – Jun 6", or "Jun 7 – 13" within one month, with thin spaces around the dash.
function formatWeek({ monday, sunday }) {
  const sameMonth = monday.getUTCMonth() === sunday.getUTCMonth();
  return `${formatDay(monday)}\u2009–\u2009${sameMonth ? sunday.getUTCDate() : formatDay(sunday)}`;
}

// "3 posts", "1 post", "No posts"
function formatCount(count) {
  return `${count || "No"} ${count === 1 ? "post" : "posts"}`;
}

function createElement(tag, className, text = "") {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

// Grid

// The highest weekly count so far, capped at 3, gets level 3, and each post
// fewer is one level lower.
function levelFor(count, highestCount) {
  return count === 0 ? 0 : 3 - (highestCount - Math.min(count, 3));
}

function buildYearLinks() {
  for (const each of years) {
    const link = createElement("a", "", String(each));
    link.href = urlFor(null, each);
    link.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (each !== year || selectedWeek) goToYear(each);
    });
    yearLinks.append(link);
    yearPicker.append(new Option(each));
  }
  yearPicker.addEventListener("change", () => goToYear(Number(yearPicker.value)));
}

function goToYear(newYear) {
  history.pushState(null, "", urlFor(null, newYear));
  renderFromUrl();
}

function showYear(newYear) {
  year = newYear;
  posts = allPosts.filter(post => yearOf(post.date) === year);
  selectedWeek = null;
  clickedCell = null;
  hideTooltip();
  weeks = makeWeeks();
  buildGrid();
  for (const link of yearLinks.children) {
    if (link.textContent === String(year)) link.setAttribute("aria-current", "true");
    else link.removeAttribute("aria-current");
  }
}

function buildGrid() {
  countText.textContent = `${formatCount(posts.length)} in`;
  yearText.textContent = year;
  yearPicker.value = year;
  cells.replaceChildren();

  const highestCount = Math.min(3, Math.max(...weeks.map(week => week.posts.length)));
  for (const week of weeks) {
    const count = week.posts.length;
    const cell = createElement("a", `cell level-${levelFor(count, highestCount)}`);
    cell.href = urlFor(week);
    cell.tabIndex = -1;
    cell.style.gridColumn = week.month + 1;
    cell.style.gridRow = week.row + 1;
    cell.setAttribute("aria-label", `${formatDay(week.monday)} to ${formatDay(week.sunday)}, ${formatCount(count).toLowerCase()}`);

    // On touch, a tap goes straight to selecting the week.
    cell.addEventListener("pointerenter", event => {
      if (event.pointerType === "mouse") showTooltip(week);
    });
    cell.addEventListener("pointerleave", hideTooltip);
    cell.addEventListener("focus", () => {
      setTabStop(week);
      if (cell.matches(":focus-visible")) showTooltip(week);
    });
    cell.addEventListener("blur", () => {
      clickedCell = null;
      hideTooltip();
    });
    cell.addEventListener("click", event => onCellClick(event, week));

    week.cell = cell;
    cells.append(cell);
  }
  setTabStop(weeks.findLast(week => week.posts.length > 0) ?? weeks[0]);
}

// The grid is one tab stop, which follows the arrow keys.
function setTabStop(week) {
  for (const { cell } of weeks) cell.tabIndex = cell === week.cell ? 0 : -1;
}

function onCellClick(event, week) {
  // The browser handles "open in new tab" and the like.
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  selectWeek(week === selectedWeek ? null : week);

  // Clicks from the keyboard have a detail of 0. Those carry on in the log.
  // Safari doesn't focus a clicked link, which Esc needs.
  const firstPost = event.detail === 0 && selectedWeek && logSections.querySelector("a");
  (firstPost || week.cell).focus({ preventScroll: !firstPost });
  if (event.detail > 0) clickedCell = week.cell;
  hideTooltip();
}

function onGridKeydown(event) {
  if (event.key === "Escape") {
    if (selectedWeek) selectWeek(null);
    // Any key press makes the browser draw the focus ring, which after a click
    // would look like the selection never cleared.
    clickedCell?.blur();
    return;
  }
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

  const week = weeks.find(week => week.cell === event.target);
  const target = {
    ArrowUp: () => weeks[week.index - 1],
    ArrowDown: () => weeks[week.index + 1],
    ArrowLeft: () => weekInMonth(week.month - 1, week.row),
    ArrowRight: () => weekInMonth(week.month + 1, week.row),
  }[event.key];
  if (!target) return;
  event.preventDefault();
  target()?.cell.focus();
}

// The same row in another month, or that month's last week if it's shorter.
function weekInMonth(month, row) {
  const weeksInMonth = weeks.filter(week => week.month === month);
  return weeksInMonth[Math.min(row, weeksInMonth.length - 1)];
}

// Tooltip

function showTooltip(week) {
  // With too many posts, the last line becomes "N more", which leaves room for one title fewer.
  const count = week.posts.length;
  const titleCount = count > MAX_TOOLTIP_TITLES ? MAX_TOOLTIP_TITLES - 1 : count;
  tooltip.replaceChildren(
    createElement("div", "summary", `${formatCount(count)} · ${formatWeek(week)}`),
    ...week.posts.slice(0, titleCount).map(post => createElement("div", "", post.title)),
  );
  if (count > titleCount) tooltip.append(createElement("div", "more", `${count - titleCount} more`));
  tooltip.hidden = false;

  // Centered on the cell, shifted only as far as needed to stay inside the window.
  const cellBox = week.cell.getBoundingClientRect();
  const centered = cellBox.left + cellBox.width / 2 - tooltip.offsetWidth / 2;
  const rightmost = document.documentElement.clientWidth - TOOLTIP_WINDOW_MARGIN - tooltip.offsetWidth;
  const left = Math.max(TOOLTIP_WINDOW_MARGIN, Math.min(centered, rightmost));

  // Above the cell, or below if that would leave the window.
  const above = cellBox.top - TOOLTIP_GAP - tooltip.offsetHeight;
  const top = above >= 0 ? above : cellBox.bottom + TOOLTIP_GAP;

  const wrapperBox = cellsWrapper.getBoundingClientRect();
  tooltip.style.left = `${Math.round(left - wrapperBox.left)}px`;
  tooltip.style.top = `${Math.round(top - wrapperBox.top)}px`;
}

function hideTooltip() {
  tooltip.hidden = true;
}

// Selecting a week

// ?year=2025 names a year and ?year=2025&week=jun-15 a week in it, by its Sunday.
// The current year alone is the bare URL. Other query params are kept.
function urlFor(week, itsYear = year) {
  const url = new URL(location.href);
  url.hash = "";
  url.searchParams.delete("year");
  url.searchParams.delete("week");
  if (week || itsYear !== currentYear) url.searchParams.set("year", itsYear);
  if (week) url.searchParams.set("week", week.urlKey);
  return url.href;
}

function renderFromUrl() {
  const param = Number(new URLSearchParams(location.search).get("year"));
  const newYear = years.includes(param) ? param : currentYear;
  if (newYear !== year) showYear(newYear);
  render(weekFromUrl());
}

// Null if the param is missing or invalid.
function weekFromUrl() {
  const key = new URLSearchParams(location.search).get("week");
  return weeks.find(week => week.urlKey === key) ?? null;
}

// Null clears the selection.
function selectWeek(week) {
  history.pushState(null, "", urlFor(week));
  render(week);
}

function render(week) {
  selectedWeek?.cell.removeAttribute("aria-current");
  selectedWeek = week;
  selectedWeek?.cell.setAttribute("aria-current", "true");
  keepScrollPosition();
  renderLog();
}

// A shorter log would make a scrolled page jump, so hold the log just tall
// enough for the current scroll position to stay valid.
function keepScrollPosition() {
  const paddingBelow = parseFloat(getComputedStyle(log.parentElement).paddingBottom);
  const height = document.documentElement.clientHeight - log.getBoundingClientRect().top - paddingBelow;
  log.style.minHeight = scrollY > 0 ? `${height}px` : "";
}

// Log

// Counts months across years, so December 2026 comes right before January 2027.
function monthNumber(date) {
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
}

function renderLog() {
  logSections.replaceChildren();
  loggedPosts = new Set();
  if (selectedWeek) {
    addLogSection(formatWeek(selectedWeek), selectedWeek.posts);
    earliestMonth = monthNumber(selectedWeek.sunday);
  } else {
    earliestMonth = Infinity;
    while (postsFromPreviousMonth().length > 0) addPreviousMonth();
  }
  updateShowMoreButton();
}

function addLogSection(heading, sectionPosts) {
  const section = createElement("section", "log-section");
  section.append(createElement("h2", "", heading));
  for (const post of [...sectionPosts].reverse()) {
    const row = createElement("div", "post");
    const link = createElement("a", "", post.title);
    link.href = post.url;
    link.target = "_blank";
    link.rel = "noopener"; // not noreferrer, so the post still sees the referrer
    const time = createElement("time", "", formatDay(post.date));
    time.dateTime = post.date.toISOString().slice(0, 10);
    row.append(link, time);
    section.append(row);
    loggedPosts.add(post);
  }
  if (sectionPosts.length === 0) section.append(createElement("p", "no-posts", "No posts for this week"));
  logSections.append(section);
  return section;
}

// The closest earlier month with posts that aren't in the log yet, or none.
function postsFromPreviousMonth() {
  const candidates = posts.filter(post => monthNumber(post.date) < earliestMonth && !loggedPosts.has(post));
  const closestMonth = Math.max(...candidates.map(post => monthNumber(post.date)));
  return candidates.filter(post => monthNumber(post.date) === closestMonth);
}

function addPreviousMonth() {
  const monthPosts = postsFromPreviousMonth();
  const { date } = monthPosts[0];
  earliestMonth = monthNumber(date);
  return addLogSection(MONTHS[date.getUTCMonth()], monthPosts);
}

function updateShowMoreButton() {
  showMoreButton.hidden = postsFromPreviousMonth().length === 0;
}

function onShowMoreClick(event) {
  const section = addPreviousMonth();
  updateShowMoreButton();
  if (event.detail === 0) section.querySelector("a").focus();
}

// The blog lists its posts at /bloglog.csv, so the page is current as soon as
// the blog deploys. The repo's copy is for running the page locally, which is
// how the link preview is drawn.
async function fetchCsv() {
  for (const url of ["/bloglog.csv", "data/posts.csv"]) {
    const response = await fetch(url, { cache: "no-cache" });
    if (response.ok) return response.text();
  }
  throw new Error("No list of posts found");
}

async function main() {
  try {
    allPosts = parsePosts(await fetchCsv());
    currentYear = yearOf(today());
    const firstYear = Math.min(currentYear, ...allPosts.map(post => yearOf(post.date)));
    years = Array.from({ length: currentYear - firstYear + 1 }, (_, i) => currentYear - i);
    monthLabels.append(...MONTHS.map(month => createElement("span", "", month.slice(0, 3))));
    buildYearLinks();
    renderFromUrl();
    if (selectedWeek) setTabStop(selectedWeek);
  } catch (err) {
    logSections.replaceChildren(createElement("p", "error", "Could not load data."));
    console.error(err);
    return;
  }
  // Only later changes are announced, not the first render.
  logSections.setAttribute("aria-live", "polite");
  cellsWrapper.addEventListener("keydown", onGridKeydown);
  showMoreButton.addEventListener("click", onShowMoreClick);
  addEventListener("keydown", event => {
    if (event.key === "Escape") hideTooltip();
  });
  addEventListener("popstate", renderFromUrl);
}

main();
