# Security overview

> **Draft, not in force.** Nobody may rely on this page yet. [What is missing](README.md#before-they-can-be-used)

We build Rona so that a mistake or a theft does as little harm as possible. This page says how. It describes the software, and no outside expert has examined it yet.

## Your data

- **On the way** it is encrypted (HTTPS), and browsers are told to use nothing else.
- **At rest** your contact and address are encrypted with a key that is not in the database.
- **Your order key** is stored only in a form that can't be turned back. We can't read it to you, so keep it.
- **Recovery copies** are encrypted with a key of their own.

## Our staff

- Everyone signs in with a key and a code from an authenticator. Risky steps ask for a fresh code.
- Each person sees only what their role and store need.
- Refunds, prices under cost and other sensitive steps can need a second person. Nobody approves their own request.
- What staff do is written to a trail that can't be changed afterwards.

## The site

- Pages load code only from our own address, and no other site can show ours inside its own.
- Before each release a check stops anything that looks like a secret or calls a service that we have not approved.
- Tests run before every release. They include attempts by staff of one store to reach another.

## If something happens

We stop the harm first, then tell the people it concerns what happened and what they can do. **[TO FILL IN: how soon, and which authority is told in each country]**

## Found a problem?

Tell us before you tell the world, and give us time to repair it. Write to **[TO FILL IN: security contact]**, not in a public issue. Use the test site, use only data of your own, and stop as soon as you have shown the problem. We will not take legal action against anyone who keeps to this. **[TO FILL IN: the owner confirms this promise]**

---

Adapted from the [Basecamp open-source policies](https://github.com/basecamp/policies) / [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changed for a perfume shop in Indonesia and Malaysia.
