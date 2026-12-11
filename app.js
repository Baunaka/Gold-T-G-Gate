
const statusText = document.getElementById("status");

async function checkPlatform() {
  try {
    const response = await fetch("/api/status");
    const data = await response.json();

    if (data.success) {
      statusText.textContent =
        "Gold T G Gate is connected successfully.";
    }
  } catch (error) {
    statusText.textContent =
      "Platform connection is not available yet.";
  }
}

function showFeature(feature) {
  alert(feature + " section is coming soon.");
}

checkPlatform();
