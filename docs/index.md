---
layout: home

hero:
  name: TxGold Business API
  text: Take and make gold-backed payments from your own systems
  tagline: Send payments, ask customers to pay, refund, and read your history. Official SDKs for JavaScript, Python and C#.
  image:
    src: /logo.png
    alt: TxGold
  actions:
    - theme: brand
      text: Quickstart
      link: /quickstart
    - theme: alt
      text: API reference
      link: /reference/
      target: _self
    - theme: alt
      text: Live demo
      link: https://demo.txgold.money

features:
  - title: Payments and refunds
    details: Pay any TxGold account, pay a request addressed to you, and refund what you received, in whole or in part.
    link: /guides/payments
  - title: Payment requests
    details: Ask a customer to pay. They get a push notification and pay in the TxGold app; you see it paid.
    link: /guides/payment-requests
  - title: Holds
    details: Hold an amount with the customer's approval, then charge what was used. Pay at the pump, rentals, deposits.
    link: /guides/holds
  - title: Memberships
    details: Offer a plan from your own site. The member approves it once in the TxGold app; TxGold charges every month, quarter or year.
    link: /guides/memberships-api
  - title: Signed requests, no shared secrets
    details: Each request is signed with your integration's own key. TxGold never sees your private key.
    link: /authentication
  - title: Build with an AI assistant
    details: Skills that teach Claude Code, GitHub Copilot and Claude to write correct TxGold code. Ask for checkout or a pump controller.
    link: /ai-assistants
  - title: A Sandbox to build in
    details: Test TxGold, demo customers who pay your requests, and the same API as production.
    link: /sandbox
---
