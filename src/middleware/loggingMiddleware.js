const { v7: uuidv7 } = require("uuid");

function requestLogger(req, res, next) {
  const startedAt = Date.now();
  req.requestId = uuidv7();

  res.on("finish", () => {
    const durationMs = Date.now() - startedAt;
    console.log(
      JSON.stringify({
        request_id: req.requestId,
        method: req.method,
        endpoint: req.originalUrl,
        status: res.statusCode,
        user_id: req.user?.id || null,
        response_time_ms: durationMs
      })
    );
  });

  next();
}

module.exports = { requestLogger };
