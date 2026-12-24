const test = require("node:test");
const assert = require("node:assert/strict");

require("./env");

const emailService = require("../utils/emailService");

test("verification and reset links use only the first frontend origin", async () => {
  const previousUrl = process.env.FRONTEND_URL;
  const previousSend = emailService.send;
  const sent = [];
  process.env.FRONTEND_URL =
    "https://meridianstudios.org, https://www.meridianstudios.org/";
  emailService.send = async (payload) => {
    sent.push(payload);
    return { messageId: "test" };
  };

  try {
    await emailService.sendVerification(
      { email: "person@example.com", name: "Person" },
      "verify-token",
    );
    await emailService.sendPasswordReset(
      { email: "person@example.com", name: "Person" },
      "reset-token",
    );

    const verifyLink = sent[0].text.match(/https:\/\/\S+/)[0];
    const resetLink = sent[1].text.match(/https:\/\/\S+/)[0];

    assert.equal(new URL(verifyLink).origin, "https://meridianstudios.org");
    assert.equal(new URL(resetLink).origin, "https://meridianstudios.org");
    assert.equal(new URL(verifyLink).pathname, "/verify-email");
    assert.equal(new URL(resetLink).pathname, "/reset-password");
    assert.ok(!verifyLink.includes(","));
    assert.ok(!resetLink.includes(","));
  } finally {
    emailService.send = previousSend;
    process.env.FRONTEND_URL = previousUrl;
  }
});
