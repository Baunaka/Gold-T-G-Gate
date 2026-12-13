
document.addEventListener("DOMContentLoaded", () => {
  console.log("Gold T G Gate is ready.");

  const statusText = document.getElementById("status");

  async function checkPlatform() {
    try {
      const response = await fetch("/api/status");
      const data = await response.json();

      if (data.success && statusText) {
        statusText.textContent =
          "Gold T G Gate is connected successfully.";
      }
    } catch (error) {
      if (statusText) {
        statusText.textContent =
          "Platform connection is not available yet.";
      }
    }
  }

  const features = document.querySelectorAll(".features div");

  features.forEach((feature) => {
    feature.style.cursor = "pointer";

    feature.addEventListener("click", () => {
      alert(feature.textContent + " feature is coming soon.");
    });
  });

  checkPlatform();

  console.log("Dashboard features loaded successfully.");
});
