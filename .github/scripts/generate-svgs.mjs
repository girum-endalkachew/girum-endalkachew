import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "girum-endalkachew";
const TOKEN = process.env.GITHUB_TOKEN;
const IS_SEED = process.argv.includes("--seed");

async function fetchGitHubData() {
  if (!TOKEN) {
    throw new Error("GITHUB_TOKEN is required unless --seed is passed.");
  }

  const query = `
    query($login: String!) {
      user(login: $login) {
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          restrictedContributionsCount
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
              }
            }
          }
        }
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
          totalCount
          nodes {
            stargazerCount
          }
        }
      }
    }
  `;

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "girum-profile-svg-generator",
    },
    body: JSON.stringify({ query, variables: { login: USERNAME } }),
  });

  if (!res.ok) {
    throw new Error(`GitHub GraphQL error: ${res.status} ${await res.text()}`);
  }

  const json = await res.json();
  if (json.errors) {
    throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  const user = json.data.user;
  const cal = user.contributionsCollection.contributionCalendar;
  const days = cal.weeks.flatMap((w) => w.contributionDays);

  // Compute streaks
  let longestStreak = 0;
  let running = 0;
  for (const d of days) {
    if (d.contributionCount > 0) {
      running++;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
  }

  let currentStreak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].contributionCount > 0) {
      currentStreak++;
    } else if (i === days.length - 1) {
      // Allow today to have 0 commits if yesterday had commits
      continue;
    } else {
      break;
    }
  }

  const totalStars = user.repositories.nodes.reduce(
    (sum, r) => sum + r.stargazerCount,
    0
  );

  return {
    totalContributions: cal.totalContributions,
    currentStreak,
    longestStreak,
    totalCommits:
      user.contributionsCollection.totalCommitContributions +
      user.contributionsCollection.restrictedContributionsCount,
    publicRepos: user.repositories.totalCount,
    totalPRs: user.contributionsCollection.totalPullRequestContributions,
    totalStars,
    days,
  };
}

function getSeedData() {
  const days = [];
  const now = new Date();
  for (let i = 364; i >= 0; i--) {
    const dt = new Date(now);
    dt.setDate(now.getDate() - i);
    const iso = dt.toISOString().slice(0, 10);
    // Realistic curve matching recent active months
    const recency = i < 140 ? 1 : 0.15;
    const wave = Math.max(0, Math.round((Math.sin(i * 0.45) + 1.1) * 4 * recency));
    days.push({ date: iso, contributionCount: i < 4 ? 5 : wave });
  }
  return {
    totalContributions: 1435,
    currentStreak: 4,
    longestStreak: 50,
    totalCommits: 1380,
    publicRepos: 35,
    totalPRs: 28,
    totalStars: 12,
    days,
  };
}

function fmt(n) {
  return Number(n).toLocaleString("en-US");
}

function renderStatsSvg(data) {
  const updated = new Date().toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return `<svg width="100%" height="236" viewBox="0 0 900 236" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="900" height="236" rx="16" fill="#191919" stroke="#DFDED7" stroke-opacity="0.2" stroke-width="1.5"/>

  <!-- Header -->
  <text x="24" y="34" fill="#FFFFFF" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="18" font-weight="800">On GitHub</text>
  <text x="876" y="34" text-anchor="end" fill="#DFDED7" fill-opacity="0.65" font-family="ui-monospace, monospace" font-size="11">Updated · ${updated}</text>

  <!-- Top 4 Bento Stat Cards -->
  <!-- Card 1: Total Contributions -->
  <g transform="translate(24, 52)">
    <rect width="202" height="106" rx="12" fill="#232914" stroke="#BDFB04" stroke-opacity="0.55" stroke-width="1.2"/>
    <text x="16" y="42" fill="#BDFB04" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="30" font-weight="900">${fmt(data.totalContributions)}</text>
    <text x="16" y="68" fill="#FFFFFF" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="12.5" font-weight="700">contributions</text>
    <text x="16" y="86" fill="#DFDED7" fill-opacity="0.75" font-family="ui-monospace, monospace" font-size="10.5">last 12 months</text>
  </g>

  <!-- Card 2: Current Streak -->
  <g transform="translate(240, 52)">
    <rect width="202" height="106" rx="12" fill="#202020" stroke="#DFDED7" stroke-opacity="0.28" stroke-width="1.2"/>
    <text x="16" y="42" fill="#FFFFFF" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="30" font-weight="900">${data.currentStreak} days</text>
    <text x="16" y="68" fill="#BDFB04" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="12.5" font-weight="700">current streak</text>
    <text x="16" y="86" fill="#DFDED7" fill-opacity="0.75" font-family="ui-monospace, monospace" font-size="10.5">active momentum</text>
  </g>

  <!-- Card 3: Longest Streak -->
  <g transform="translate(456, 52)">
    <rect width="202" height="106" rx="12" fill="#202020" stroke="#DFDED7" stroke-opacity="0.28" stroke-width="1.2"/>
    <text x="16" y="42" fill="#FFFFFF" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="30" font-weight="900">${data.longestStreak} days</text>
    <text x="16" y="68" fill="#BDFB04" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="12.5" font-weight="700">longest streak</text>
    <text x="16" y="86" fill="#DFDED7" fill-opacity="0.75" font-family="ui-monospace, monospace" font-size="10.5">consistency record</text>
  </g>

  <!-- Card 4: Total Commits -->
  <g transform="translate(672, 52)">
    <rect width="204" height="106" rx="12" fill="#232914" stroke="#BDFB04" stroke-opacity="0.55" stroke-width="1.2"/>
    <text x="16" y="42" fill="#BDFB04" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="30" font-weight="900">${fmt(data.totalCommits)}</text>
    <text x="16" y="68" fill="#FFFFFF" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="12.5" font-weight="700">commits</text>
    <text x="16" y="86" fill="#DFDED7" fill-opacity="0.75" font-family="ui-monospace, monospace" font-size="10.5">past year</text>
  </g>

  <!-- Bottom 3 Pill Cards -->
  <g transform="translate(24, 174)">
    <rect width="274" height="40" rx="10" fill="#222222" stroke="#DFDED7" stroke-opacity="0.22"/>
    <text x="20" y="25" fill="#BDFB04" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="16" font-weight="900">${fmt(data.publicRepos)}</text>
    <text x="64" y="24.5" fill="#DFDED7" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="13" font-weight="600">public repositories</text>
  </g>

  <g transform="translate(313, 174)">
    <rect width="274" height="40" rx="10" fill="#222222" stroke="#DFDED7" stroke-opacity="0.22"/>
    <text x="20" y="25" fill="#BDFB04" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="16" font-weight="900">${fmt(data.totalPRs)}</text>
    <text x="64" y="24.5" fill="#DFDED7" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="13" font-weight="600">pull requests</text>
  </g>

  <g transform="translate(602, 174)">
    <rect width="274" height="40" rx="10" fill="#222222" stroke="#DFDED7" stroke-opacity="0.22"/>
    <text x="20" y="25" fill="#BDFB04" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="16" font-weight="900">${fmt(data.totalStars)}</text>
    <text x="64" y="24.5" fill="#DFDED7" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="13" font-weight="600">stars earned</text>
  </g>
</svg>
`;
}

function renderHeatmapSvg(data) {
  // Group last ~28 weeks (7 rows x 28 cols) with numbered cells like the reference
  const recent = data.days.slice(-196);
  const cols = 28;
  const rows = 7;
  const cellW = 28;
  const cellH = 22;
  const gap = 3;
  const startX = 24;
  const startY = 48;

  const monthNames = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  let monthLabels = "";
  let lastMonth = -1;

  let cells = "";
  for (let c = 0; c < cols; c++) {
    const firstDayIdx = c * rows;
    if (firstDayIdx < recent.length) {
      const m = new Date(recent[firstDayIdx].date).getMonth();
      if (m !== lastMonth) {
        lastMonth = m;
        const mx = startX + c * (cellW + gap);
        monthLabels += `<text x="${mx}" y="38" fill="#DFDED7" fill-opacity="0.7" font-family="ui-monospace, monospace" font-size="10.5">${monthNames[m]}</text>`;
      }
    }

    for (let r = 0; r < rows; r++) {
      const idx = c * rows + r;
      if (idx >= recent.length) continue;
      const count = recent[idx].contributionCount;
      const x = startX + c * (cellW + gap);
      const y = startY + r * (cellH + gap);

      let fill = "#232323";
      let textFill = "#555555";
      if (count >= 10) {
        fill = "#BDFB04";
        textFill = "#191919";
      } else if (count >= 5) {
        fill = "#88b803";
        textFill = "#191919";
      } else if (count >= 2) {
        fill = "#506d04";
        textFill = "#FFFFFF";
      } else if (count >= 1) {
        fill = "#2d3b08";
        textFill = "#BDFB04";
      }

      cells += `<rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="4" fill="${fill}"/>`;
      if (count > 0) {
        cells += `<text x="${x + cellW / 2}" y="${y + 15}" text-anchor="middle" fill="${textFill}" font-family="ui-monospace, monospace" font-size="9.5" font-weight="700">${count}</text>`;
      }
    }
  }

  return `<svg width="100%" height="248" viewBox="0 0 900 248" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="900" height="248" rx="16" fill="#191919" stroke="#DFDED7" stroke-opacity="0.2" stroke-width="1.5"/>
  <text x="24" y="24" fill="#FFFFFF" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="14" font-weight="700">${fmt(data.totalContributions)} contributions in the past 12 months</text>
  ${monthLabels}
  ${cells}
  <text x="744" y="236" fill="#DFDED7" fill-opacity="0.65" font-family="ui-monospace, monospace" font-size="10">Less</text>
  <rect x="774" y="227" width="12" height="12" rx="3" fill="#232323"/>
  <rect x="790" y="227" width="12" height="12" rx="3" fill="#2d3b08"/>
  <rect x="806" y="227" width="12" height="12" rx="3" fill="#506d04"/>
  <rect x="822" y="227" width="12" height="12" rx="3" fill="#88b803"/>
  <rect x="838" y="227" width="12" height="12" rx="3" fill="#BDFB04"/>
  <text x="856" y="236" fill="#DFDED7" fill-opacity="0.65" font-family="ui-monospace, monospace" font-size="10">More</text>
</svg>
`;
}

function renderActivitySvg(data) {
  const last30 = data.days.slice(-30);
  const sum30 = last30.reduce((s, d) => s + d.contributionCount, 0);
  const maxVal = Math.max(5, ...last30.map((d) => d.contributionCount));

  const chartX = 54;
  const chartY = 48;
  const chartW = 816;
  const chartH = 148;
  const baseY = chartY + chartH;

  const pts = last30.map((d, i) => {
    const x = chartX + (i / (last30.length - 1)) * chartW;
    const y = baseY - (d.contributionCount / maxVal) * chartH;
    return { x, y, count: d.contributionCount };
  });

  // Smooth cubic bezier path
  let linePath = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const cx = ((p0.x + p1.x) / 2).toFixed(1);
    linePath += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${baseY} Z`;

  const dots = pts
    .filter((_, i) => i % 2 === 0 || i === pts.length - 1)
    .map(
      (p) =>
        `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="#191919" stroke="#BDFB04" stroke-width="2"/>`
    )
    .join("");

  return `<svg width="100%" height="232" viewBox="0 0 900 232" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="areaFill" x1="0" y1="${chartY}" x2="0" y2="${baseY}" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#BDFB04" stop-opacity="0.38"/>
      <stop offset="100%" stop-color="#BDFB04" stop-opacity="0.02"/>
    </linearGradient>
  </defs>
  <rect width="900" height="232" rx="16" fill="#191919" stroke="#DFDED7" stroke-opacity="0.2" stroke-width="1.5"/>
  <text x="24" y="28" fill="#BDFB04" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="14" font-weight="800">${fmt(sum30)}</text>
  <text x="64" y="28" fill="#FFFFFF" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="14" font-weight="600">contributions across the last 30 days</text>

  <!-- Gridlines -->
  <line x1="${chartX}" y1="${chartY}" x2="${chartX + chartW}" y2="${chartY}" stroke="#DFDED7" stroke-opacity="0.1" stroke-dasharray="4 4"/>
  <line x1="${chartX}" y1="${chartY + chartH / 2}" x2="${chartX + chartW}" y2="${chartY + chartH / 2}" stroke="#DFDED7" stroke-opacity="0.1" stroke-dasharray="4 4"/>
  <line x1="${chartX}" y1="${baseY}" x2="${chartX + chartW}" y2="${baseY}" stroke="#DFDED7" stroke-opacity="0.22"/>

  <text x="42" y="${chartY + 4}" text-anchor="end" fill="#DFDED7" fill-opacity="0.55" font-family="ui-monospace, monospace" font-size="10">${maxVal}</text>
  <text x="42" y="${chartY + chartH / 2 + 4}" text-anchor="end" fill="#DFDED7" fill-opacity="0.55" font-family="ui-monospace, monospace" font-size="10">${Math.round(maxVal / 2)}</text>
  <text x="42" y="${baseY + 4}" text-anchor="end" fill="#DFDED7" fill-opacity="0.55" font-family="ui-monospace, monospace" font-size="10">0</text>

  <path d="${areaPath}" fill="url(#areaFill)"/>
  <path d="${linePath}" stroke="#BDFB04" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  ${dots}

  <text x="${chartX}" y="216" fill="#DFDED7" fill-opacity="0.6" font-family="ui-monospace, monospace" font-size="10">30 days ago</text>
  <text x="${chartX + chartW}" y="216" text-anchor="end" fill="#BDFB04" font-family="ui-monospace, monospace" font-size="10" font-weight="700">Today</text>
</svg>
`;
}

async function main() {
  const data = IS_SEED ? getSeedData() : await fetchGitHubData();
  const outDir = path.resolve("assets");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "stats.svg"), renderStatsSvg(data));
  fs.writeFileSync(path.join(outDir, "heatmap.svg"), renderHeatmapSvg(data));
  fs.writeFileSync(path.join(outDir, "activity.svg"), renderActivitySvg(data));
  console.log("Generated stats.svg, heatmap.svg, and activity.svg successfully.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
