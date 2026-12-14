
const API = "/api";

const authSection = document.getElementById("authSection");
const dashboardSection = document.getElementById("dashboardSection");
const welcomeSection = document.getElementById("welcomeSection");
const message = document.getElementById("message");
const pageContent = document.getElementById("pageContent");
const pageTitle = document.getElementById("pageTitle");
const serviceSection = document.getElementById("serviceSection");

let currentMember = null;

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

function money(value) {
  return "K" + Number(value || 0).toFixed(2);
}

function showMessage(text, type = "success") {
  if (!message) return;

  message.textContent = text;
  message.className = "message " + type;

  if (!text) {
    message.classList.add("hidden");
  } else {
    message.classList.remove("hidden");
  }
}

function clearMessage() {
  if (!message) return;

  message.textContent = "";
  message.className = "message hidden";
}


async function api(endpoint, options = {}) {
  const response = await fetch(API + endpoint, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || data.message || "Something went wrong.");
  }

  return data;
}

function post(endpoint, body) {
  return api(endpoint, {
    method: "POST",
    body: JSON.stringify(body)
  });
}

async function showDashboard(member) {
  currentMember = member;

  authSection?.classList.add("hidden");
  welcomeSection?.classList.add("hidden");
  dashboardSection?.classList.remove("hidden");

  document.getElementById("memberName").textContent =
    member.full_name || "Member";

  document.getElementById("memberPhone").textContent =
    member.phone || "";

  await loadWallet();
}



async function loadWallet() {
  try {
    const data = await api("/wallet");

    const balance = data.balance ?? 0;

    document.getElementById("walletBalance").textContent =
      money(balance);

    clearMessage();

  } catch (error) {
    console.error("Wallet error:", error);

    showMessage(
      "Wallet error: " + error.message,
      "error"
    );
  }
}





// REGISTER
document.getElementById("registerForm")
  ?.addEventListener("submit", async event => {
    event.preventDefault();

    try {
      const result = await post("/register", {
        full_name: document.getElementById("registerName").value,
        phone: document.getElementById("registerPhone").value,
        password: document.getElementById("registerPassword").value
      });

      await showDashboard(result.member);
      showMessage("Registration successful.");
    } catch (error) {
      showMessage(error.message, "error");
    }
  });

// LOGIN
document.getElementById("loginForm")
  ?.addEventListener("submit", async event => {
    event.preventDefault();

    try {
      const result = await post("/login", {
        phone: document.getElementById("loginPhone").value,
        password: document.getElementById("loginPassword").value
      });

      await showDashboard(result.member);
      showMessage("Login successful.");
    } catch (error) {
      showMessage(error.message, "error");
    }
  });

// LOGOUT
document.getElementById("logoutBtn")
  ?.addEventListener("click", async () => {
    try {
      await post("/logout", {});
      currentMember = null;
      location.reload();
    } catch (error) {
      showMessage(error.message, "error");
    }
  });

// DASHBOARD NAVIGATION
document.querySelectorAll("[data-page]")
  .forEach(button => {
    button.addEventListener("click", () => {
      openPage(button.dataset.page);
    });
  });

document.getElementById("backBtn")
  ?.addEventListener("click", () => {
    serviceSection?.classList.add("hidden");
    dashboardSection?.classList.remove("hidden");
  });

async function openPage(page) {
  dashboardSection?.classList.add("hidden");
  serviceSection?.classList.remove("hidden");

  try {
    const pages = {
      tasks: loadTasks,
      affiliate: loadAffiliate,
      vip: loadVIP,
      referrals: loadReferrals,
      advertiser: showAdvertiserForm,
      transactions: loadTransactions,
      notifications: loadNotifications,
      support: showSupportForm,
      admin: loadAdmin
    };

    if (!pages[page]) {
      throw new Error("Page not found.");
    }

    await pages[page]();
  } catch (error) {
    pageContent.innerHTML =
      `<p class="error">${escapeHTML(error.message)}</p>`;
  }
}

// TASKS
async function loadTasks() {
  pageTitle.textContent = "Available Tasks";

  const data = await api("/tasks");
  const tasks = data.tasks || [];

  if (!tasks.length) {
    pageContent.innerHTML = "<p>No tasks available right now.</p>";
    return;
  }

  pageContent.innerHTML = tasks.map(task => `
    <div class="item-card">
      <h3>${escapeHTML(task.title)}</h3>
      <p>${escapeHTML(task.description)}</p>
      <p>Advertised reward: ${money(task.reward)}</p>
      <p class="small-note">
        Rewards depend on advertiser funding and task verification.
      </p>
      <form class="task-form" data-task-id="${task.id}">
        <textarea name="proof" placeholder="Enter your task proof" required></textarea>
        <button class="primary-btn" type="submit">Submit Task</button>
      </form>
    </div>
  `).join("");

  document.querySelectorAll(".task-form")
    .forEach(form => {
      form.addEventListener("submit", async event => {
        event.preventDefault();

        try {
          await post(`/tasks/${form.dataset.taskId}/submit`, {
            proof: form.elements.proof.value
          });

          showMessage("Task submitted for review.");
          await loadTasks();
        } catch (error) {
          showMessage(error.message, "error");
        }
      });
    });
}

// AFFILIATE
async function loadAffiliate() {
  pageTitle.textContent = "Affiliate Campaigns";

  const data = await api("/affiliate/campaigns");
  const campaigns = data.campaigns || [];

  if (!campaigns.length) {
    pageContent.innerHTML = "<p>No affiliate campaigns available.</p>";
    return;
  }

  pageContent.innerHTML = campaigns.map(campaign => `
    <div class="item-card">
      <h3>${escapeHTML(campaign.title)}</h3>
      <p>${escapeHTML(campaign.description || "")}</p>
      <p>Commission: ${escapeHTML(campaign.commission || "See campaign terms")}</p>
      <button class="primary-btn affiliate-link-btn"
        data-id="${campaign.id}">
        Create My Link
      </button>
      <p class="affiliate-result" id="affiliate-${campaign.id}"></p>
    </div>
  `).join("");

  document.querySelectorAll(".affiliate-link-btn")
    .forEach(button => {
      button.addEventListener("click", async () => {
        try {
          const result = await post(
            `/affiliate/campaigns/${button.dataset.id}/link`, {}
          );

          const link = result.url || result.link || "";

          document.getElementById(
            `affiliate-${button.dataset.id}`
          ).textContent = link || "Your link was created.";
        } catch (error) {
          showMessage(error.message, "error");
        }
      });
    });
}

// VIP MEMBERSHIP
async function loadVIP() {
  pageTitle.textContent = "VIP Membership";

  const data = await api("/vip");
  const plans = data.plans || [];

  pageContent.innerHTML = `
    <p>VIP plans provide membership features only.
    They do not guarantee income or rewards.</p>

    <div class="item-grid">
      ${plans.map(plan => `
        <div class="item-card">
          <h3>${escapeHTML(plan.name)}</h3>
          <p>Price: ${money(plan.price)}</p>
          <p>${escapeHTML(plan.description || "")}</p>
        </div>
      `).join("")}
    </div>
  `;
}

// REFERRAL TRACKING
async function loadReferrals() {
  pageTitle.textContent = "Referral Tracking";

  const data = await api("/referrals");

  pageContent.innerHTML = `
    <div class="item-card">
      <h3>Your Referral Code</h3>
      <p><strong>${escapeHTML(data.referral_code || "Not available")}</strong></p>
      <p>Invited members: ${Number(data.invited_members || 0)}</p>
      <p class="small-note">
        Referral codes track invitations. They do not generate recruitment payments.
      </p>
    </div>
  `;
}

// ADVERTISER CAMPAIGN REQUEST
function showAdvertiserForm() {
  pageTitle.textContent = "Advertise With Us";

  pageContent.innerHTML = `
    <div class="item-card">
      <h3>Request an Advertising Campaign</h3>
      <p>Submit your business campaign details for review.</p>

      <form id="advertiserForm">
        <label>Business name</label>
        <input name="business_name" required maxlength="120">

        <label>Campaign title</label>
        <input name="title" required maxlength="150">

        <label>Description</label>
        <textarea name="description" required></textarea>

        <label>Proposed budget (K)</label>
        <input name="budget" type="number" min="1" step="0.01" required>

        <label>Website or destination URL</label>
        <input name="destination_url" type="url" placeholder="https://example.com">

        <button class="primary-btn" type="submit">
          Submit Campaign Request
        </button>
      </form>

      <p class="small-note">
        Submitting a request does not charge you or automatically publish an advertisement.
      </p>
    </div>
  `;

  document.getElementById("advertiserForm")
    .addEventListener("submit", async event => {
      event.preventDefault();

      const form = event.target;

      try {
        await post("/advertiser/campaigns", {
          business_name: form.elements.business_name.value,
          title: form.elements.title.value,
          description: form.elements.description.value,
          budget: Number(form.elements.budget.value),
          destination_url: form.elements.destination_url.value
        });

        showMessage("Campaign request submitted for review.");
        form.reset();
      } catch (error) {
        showMessage(error.message, "error");
      }
    });
}

// WALLET TRANSACTIONS
async function loadTransactions() {
  pageTitle.textContent = "Wallet Transactions";

  const data = await api("/transactions");
  const transactions = data.transactions || [];

  if (!transactions.length) {
    pageContent.innerHTML = "<p>No transactions recorded.</p>";
    return;
  }

  pageContent.innerHTML = `
    <div class="item-card">
      ${transactions.map(item => `
        <div class="transaction-row">
          <strong>${escapeHTML(item.type || "Transaction")}</strong>
          <span>${money(item.amount)}</span>
          <p>${escapeHTML(item.description || "")}</p>
          <small>${escapeHTML(item.status || "")}</small>
        </div>
      `).join("")}
    </div>
  `;
}

// NOTIFICATIONS
async function loadNotifications() {
  pageTitle.textContent = "Notifications";

  const data = await api("/notifications");
  const notifications = data.notifications || [];

  if (!notifications.length) {
    pageContent.innerHTML = "<p>You have no notifications.</p>";
    return;
  }

  pageContent.innerHTML = notifications.map(item => `
    <div class="item-card">
      <h3>${escapeHTML(item.title || "Notification")}</h3>
      <p>${escapeHTML(item.message || "")}</p>
      <small>${escapeHTML(item.created_at || "")}</small>
      ${
        item.is_read
          ? "<p>Read</p>"
          : `<button class="secondary-btn read-notification"
              data-id="${item.id}">Mark as read</button>`
      }
    </div>
  `).join("");

  document.querySelectorAll(".read-notification")
    .forEach(button => {
      button.addEventListener("click", async () => {
        try {
          await api(`/notifications/${button.dataset.id}/read`, {
            method: "PATCH"
          });

          await loadNotifications();
        } catch (error) {
          showMessage(error.message, "error");
        }
      });
    });
}

// SUPPORT
function showSupportForm() {
  pageTitle.textContent = "Customer Support";

  pageContent.innerHTML = `
    <div class="item-card">
      <h3>Contact Support</h3>

      <form id="supportForm">
        <label>Subject</label>
        <input name="subject" required maxlength="150">

        <label>Message</label>
        <textarea name="message" required></textarea>

        <button class="primary-btn" type="submit">
          Send Message
        </button>
      </form>
    </div>
  `;

  document.getElementById("supportForm")
    .addEventListener("submit", async event => {
      event.preventDefault();

      const form = event.target;

      try {
        await post("/support", {
          subject: form.elements.subject.value,
          message: form.elements.message.value
        });

        showMessage("Support message sent.");
        form.reset();
      } catch (error) {
        showMessage(error.message, "error");
      }
    });
}

// ADMIN DASHBOARD
async function loadAdmin() {
  pageTitle.textContent = "Administration";

  if (!currentMember || currentMember.role !== "admin") {
    throw new Error("Administrator access is required.");
  }

  const data = await api("/admin/overview");
  const stats = data.overview || data;

  pageContent.innerHTML = `
    <div class="item-grid">
      <div class="item-card">
        <h3>Members</h3>
        <p>${Number(stats.total_members || 0)}</p>
      </div>

      <div class="item-card">
        <h3>Tasks</h3>
        <p>${Number(stats.total_tasks || 0)}</p>
      </div>

      <div class="item-card">
        <h3>Submissions</h3>
        <p>${Number(stats.total_submissions || 0)}</p>
      </div>

      <div class="item-card">
        <h3>Campaigns</h3>
        <p>${Number(stats.total_campaigns || 0)}</p>
      </div>
    </div>

    <div class="item-card">
      <h3>Administrator notice</h3>
      <p>Use approved advertiser budgets and verify task submissions.</p>
      <p>Wallet transfers and withdrawals are currently demo-only.</p>
    </div>
  `;
}

// DEPOSIT BUTTON
document.getElementById("depositBtn")
  ?.addEventListener("click", () => {
    alert(
      "Real deposits are not available yet. An approved payment provider is required."
    );
  });

// WITHDRAW BUTTON
document.getElementById("withdrawBtn")
  ?.addEventListener("click", () => {
    alert(
      "Real withdrawals are not available yet. No money will be transferred."
    );
  });

// CHECK EXISTING LOGIN SESSION
async function initializeApp() {
  try {
    const result = await api("/me");
    await showDashboard(result.member);
  } catch (error) {
    authSection?.classList.remove("hidden");
    welcomeSection?.classList.remove("hidden");
    dashboardSection?.classList.add("hidden");
    serviceSection?.classList.add("hidden");
  }
}

initializeApp();
  
