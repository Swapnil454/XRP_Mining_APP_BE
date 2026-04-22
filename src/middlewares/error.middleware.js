export const notFoundHandler = (req, res, _next) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
};

export const errorHandler = (error, _req, res, _next) => {
  const statusCode =
    error.statusCode ||
    error.http_code ||
    (error.name === "MulterError" ? 400 : 500);

  res.status(statusCode).json({
    success: false,
    message: error.message || "Internal server error.",
    ...(typeof error.code === "string" && error.code.trim()
      ? { code: error.code.trim() }
      : {}),
    ...(error.meta && typeof error.meta === "object" ? error.meta : {}),
    ...(process.env.NODE_ENV !== "production" && error.details
      ? { details: error.details }
      : {}),
  });
};
