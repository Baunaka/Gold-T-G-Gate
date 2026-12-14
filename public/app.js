
document.addEventListener("DOMContentLoaded", () => {
  const statusText = document.getElementById("status");
  const message = document.getElementById("message");
  const authSection = document.getElementById("authSection");
  const dashboard = document.getElementById("dashboard");

  const registerForm = document.getElementById("registerForm");
  const loginForm = document.getElementById("loginForm");
  const logoutBtn = document.getElementById("logoutBtn");

  function showMessage(text, success = false) {
    message.textContent = text;
    message.style.color = success ? "green" : "red";
  }

  function showDashboard(member) {
    authSection.hidden = true;
    dashboard.hidden = false;

    document.getElementById("memberName").textContent =
      member.full_name || "Member";

    document.getElementById("walletBalance").textContent =
      "K " + Number(member.balance_pgk || 0).toFixed(2);
  }

  function showLogin() {
    authSection.hidden = false;
    dashboard.hidden = true;
  }

  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Something went wrong.");
    }

    return data;
  }

  async function checkSession() {
    try {
      const data = await apiRequest("/api/me");
      showDashboard(data.member);
    } catch (error) {
      showLogin();
    }
  }

  registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const formData = new FormData(registerForm);

    const details = {
      fullName: formData.get("fullName"),
      phone: formData.get("phone"),
      password: formData.get("password"),
      referral: formData.get("referral")
    };

    try {
      showMessage("Creating your account...");

      await apiRequest("/api/register", {
        method: "POST",
        body: JSON.stringify(details)
      });

      registerForm.reset();
      await checkSession();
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

      loginForm.reset();
      await checkSession();
      showMessage("Login successful.", true);

    } catch (error) {
      showMessage(error.message);
    }
  });

  logoutBtn.addEventListener("click", async () => {
    try {
      await apiRequest("/api/logout", {
        method: "POST"
      });

      showLogin();
      showMessage("You have logged out successfully.", true);

    } catch (error) {
      showMessage(error.message);
    }
  });

  document.querySelectorAll(".features div").forEach((feature) => {
    feature.addEventListener("click", () => {
      alert(feature.textContent + " is not available yet.");
    });
  });

  async function checkPlatform() {
    try {
      await apiRequest("/api/status");
      statusText.textContent = "Platform connected successfully.";
    } catch (error) {
      statusText.textContent = "Platform connection unavailable.";
    }
  }

  checkPlatform();
  checkSession();
});
