async function retry(fn, options = {}) {
  const { retries = 3, factor = 2, minTimeoutMs = 2000, logger = console, shouldRetry = () => true } = options;
  let delay = minTimeoutMs;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      if (attempt === retries || !shouldRetry(error)) {
        throw error;
      }
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(`Retry attempt ${attempt + 1} after failure: ${message}`);
      await new Promise((resolve) => setTimeout(resolve, delay));
      delay *= factor;
    }
  }
}

module.exports = { retry };
