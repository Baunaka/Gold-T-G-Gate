
document.addEventListener("DOMContentLoaded", () => {
  const authSection = document.getElementById("authSection");
  const dashboard = document.getElementById("dashboard");
  const message = document.getElementById("message");
  const statusText = document.getElementById("status");

  const registerForm = document.getElementById("registerForm");
  const loginForm = document.getElementById("loginForm");
  const logoutBtn = document.getElementById("logoutBtn");

  function showMessage(text, success = false) {
    if (!message) return;
    message.textContent = text;
    message.style.color = success ? "green" : "red";
  }

  function showDashboard(member) {
    authSection.hidden = true;
    authSection.style.display = "none";

    dashboard.hidden = false;
    dashboard.style.display = "block";

    document.getElementById("memberName").textContent =
      member.full_name || "Member";

    document.getElementById("walletBalance").textContent =
      "K " + Number(member.balance_pgk || 0).toFixed(2);
  }

  function showLogin() {
    dashboard.hidden = true;
    dashboard.style.display = "none";

    authSection.hidden = false;
    authSection.style.display = "block";
  }

  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Request failed.");
    }

    return data;
  }

  async function loadDashboard() {
    const data = await apiRequest("/api/me");
    showDashboard(data.member);
    return true;
  }

  registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const formData = new FormData(registerForm);

    try {
      showMessage("Creating account...");

      await apiRequest("/api/register", {
        method: "POST",
        body: JSON.stringify({
          fullName: formData.get("fullName"),
          phone: formData.get("phone"),
          password: formData.get("password"),
          referral: formData.get("referral")
        })
      });

      await loadDashboard();
      registerForm.reset();
      showMessage("Account created successfully.", true);

    } catch (error) {
      showMessage(error.message);
    }
  });

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const formData = new FormData(loginForm);

    try {
      showMessage("Logging in...");

      await apiRequest("/api/login", {
        method: "POST",
        body: JSON.stringify({
          phone: formData.get("phone"),
          password: formData.get("password")
        })
      });

      await loadDashboard();
      loginForm.reset();
      showMessage("Login successful. Welcome!", true);

    } catch (error) {
      showMessage("Dashboard loading failed: " + error.message);
    }
  });

  logoutBtn.addEventListener("click", async () => {
    try {
      await apiRequest("/api/logout", { method: "POST" });
      showLogin();
      showMessage("You have logged out successfully.", true);
    } catch (error) {
      showMessage(error.message);
    }
  });

  async function startApp() {
    try {
      await apiRequest("/api/status");
      statusText.textContent = "Platform connected successfully.";
    } catch (error) {
      statusText.textContent = "Platform connection unavailable.";
    }

    try {
      await loadDashboard();
    } catch (error) {
      showLogin();
    }
  }

  startApp();
});
