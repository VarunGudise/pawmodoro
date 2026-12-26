import { getReport, localDay } from "../lib/api.js";
import { readState } from "../lib/store.js";
import { $, element } from "./ui.js";

const hourName = (hour) => `${hour % 12 || 12} ${hour < 12 ? "AM" : "PM"}`;
const dayName = (day) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: "short" });

/** A bar chart with hover and keyboard tooltips, plus the same numbers as a table. */
function drawColumns(target, items, unit) {
  const most = Math.max(1, ...items.map((item) => item.value));
  const chart = element("div", "chart");
  const axis = element("div", "axis");
  const table = element("table");
  for (const { label, tick, value } of items) {
    const text = `${label}: ${value} ${unit}`;
    const column = element("div", "column");
    column.tabIndex = 0;
    column.setAttribute("role", "img");
    column.setAttribute("aria-label", text);
    const bar = element("div", "bar");
    bar.style.height = `${(value / most) * 100}%`;
    if (value === most) bar.append(element("span", "peak", value));
    bar.append(element("span", "tip", text));
    column.append(bar);
    chart.append(column);
    axis.append(element("span", "", tick));
    const row = element("tr");
    row.append(element("td", "", label), element("td", "", value));
    table.append(row);
  }
  const details = element("details");
  details.append(element("summary", "", "Show as a table"), table);
  $(target).replaceChildren(chart, axis, details);
}

function drawSites(sites) {
  if (!sites.length) return $("sites").replaceChildren(element("p", "soft", "Nothing blocked yet."));
  const most = sites[0].count;
  $("sites").replaceChildren(
    ...sites.map(({ domain, count }) => {
      const row = element("div", "site");
      const bar = element("div", "bar");
      bar.style.width = `${(count / most) * 100}%`;
      const track = element("div");
      track.append(bar);
      row.append(element("span", "", domain), track, element("span", "", count));
      return row;
    }),
  );
}

function show(report) {
  $("insight").textContent = report.insight;
  $("minutes").textContent = report.total_minutes;
  $("sessions").textContent = report.sessions;
  $("completed").textContent = report.completed;
  drawColumns(
    "daily",
    report.daily.map(({ day, minutes }) => ({ label: dayName(day), tick: dayName(day), value: minutes })),
    "minutes",
  );
  drawColumns(
    "hourly",
    report.by_hour.map((value, hour) => ({
      label: hourName(hour),
      tick: hour % 6 === 0 ? hourName(hour) : "",
      value,
    })),
    "blocked",
  );
  drawSites(report.top_sites);
  $("report").hidden = false;
}

$("settings").onclick = () => chrome.runtime.openOptionsPage();

const { settings, totals } = await readState();
const soFar = `${totals.minutes} focused minutes in ${totals.sessions} sessions so far.`;
if (!settings.shareReports) {
  $("insight").textContent = `${soFar} Turn on "Weekly report" in settings to see your patterns.`;
} else {
  try {
    show(await getReport(localDay(Date.now())));
  } catch (error) {
    $("insight").textContent = `${soFar} The full report isn't available: ${error.message}.`;
  }
}
