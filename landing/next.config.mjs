export default {
  ...(process.env.NODE_ENV === "development" ? {
    async rewrites() {
      return [{ source: "/api/waitlist", destination: "http://127.0.0.1:8797/api/waitlist" }]
    },
  } : { output: "export" }),
  // Lets phones on the home network or Tailscale use the dev server.
  allowedDevOrigins: ["192.168.1.*", "100.95.223.113"],
}
