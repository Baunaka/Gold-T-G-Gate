
document.addEventListener("DOMContentLoaded", () => {
  console.log("Gold T G Gate is ready.");

  const features = document.querySelectorAll(".features div");

  features.forEach((feature) => {
    feature.style.cursor = "pointer";

    feature.addEventListener("click", () => {
      alert(feature.textContent + " feature is coming soon.");
    });
  });

  console.log("Dashboard features loaded successfully.");
});
