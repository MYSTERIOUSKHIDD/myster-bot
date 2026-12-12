async function replyWithAi(config, text) {
  if (!config.aiApiKey) {
    return "AI is not configured. Set AI_API_KEY in Railway variables.";
  }

  const response = await fetch(config.aiApiUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${config.aiApiKey}`
    },
    body: JSON.stringify({
      model: config.aiModel,
      messages: [
        { role: "system", content: config.aiSystemPrompt },
        { role: "user", content: text }
      ],
      temperature: 0.7
    }),
    signal: AbortSignal.timeout(30000)
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`AI API ${response.status}: ${detail.slice(0, 300)}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content?.trim() ||
    data.response?.trim() ||
    "I could not generate a response.";
}

module.exports = { replyWithAi };
