
document.addEventListener("DOMContentLoaded", () => {
  console.log("Gold T G Gate is ready.");

  async function checkServer() {
    try {
      const response = await fetch("/api/status");
      const data = await response.json();

      console.log("Server status:", data);
    } catch (error) {
      console.error("Server connection failed:", error);
    }
  }

  checkServer();
});
