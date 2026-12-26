"use strict";

require("dotenv").config();

const required = [
    "MPESA_CONSUMER_KEY",
    "MPESA_CONSUMER_SECRET",
    "MPESA_SHORTCODE",
    "MPESA_PASSKEY",
    "MPESA_CALLBACK_URL"
];

const missing = required.filter((name) => !String(process.env[name] || "").trim());

console.log("M-Pesa Daraja preflight");
for (const name of required) {
    console.log(`${name}: ${process.env[name] ? "set" : "missing"}`);
}

const problems = [...missing];

const callbackUrl = String(process.env.MPESA_CALLBACK_URL || "").trim();
if (callbackUrl) {
    try {
        const callback = new URL(callbackUrl);
        if (callback.protocol !== "https:") {
            problems.push("MPESA_CALLBACK_URL must use HTTPS");
        }
        if (!callback.pathname.endsWith("/api/payments/mpesa/callback")) {
            problems.push("MPESA_CALLBACK_URL must end with /api/payments/mpesa/callback");
        }
    } catch {
        problems.push("MPESA_CALLBACK_URL is not a valid URL");
    }
}

const environment = String(process.env.MPESA_ENVIRONMENT || "sandbox").trim();
if (!["sandbox", "production"].includes(environment)) {
    problems.push("MPESA_ENVIRONMENT must be sandbox or production");
}

for (const name of ["MPESA_CONSUMER_KEY", "MPESA_CONSUMER_SECRET", "MPESA_PASSKEY"]) {
    const value = String(process.env[name] || "").trim();
    if (value && /^(change-me|replace-me|your[_-]|<)/i.test(value)) {
        problems.push(`${name} is still a placeholder`);
    }
}

if (problems.length) {
    console.log(`Status: not ready (${problems.length} issue(s))`);
    for (const problem of [...new Set(problems)]) {
        console.log(`- ${problem}`);
    }
    process.exitCode = 1;
} else {
    console.log(`MPESA_ENVIRONMENT: ${environment}`);
    console.log("Status: configuration present");
}
