# Four-minute judge walkthrough

Open [Genie](https://twiggyserver-production-5116d079.up.railway.app). Before presenting, register a synthetic Bengaluru account, veg, peanut excluded, ₹1,000 budget, empty cart. Use a second private window for a guest. Prepare the [external SDK session](../README.md#mcp-connection) through the definition of `call` using the separate ₹500 evaluator profile. Keep tokens, invite links, IDs for confirmation and personal data off screen. Use a fresh chat.

| Time | Action | What to show |
|---|---|---|
| 0:00–0:35 | Expand current meal picks. Dictate “Add one Mysore Masala Dosa from Chaat Hub 1”, stop, check the transcript and send. Try Read aloud. | The picks depend on IST. Show the trace and actual response. If asked, select the ₹343 dish at R001. |
| 0:35–1:05 | With only D0001 in the cart, send “isko do kar do”. Then send `add D0010`. | Two dosas cost ₹686. Lemon Rice (Regular) contains peanut. Verify rejection and unchanged cart. The attempted total ₹914 is below the cap. |
| 1:05–1:50 | Start group order and privately open the invite in the guest window. Join as veg with no exclusions and sufficient budget. Add one ₹286 Idli Sambar (D0005). | Host sees ₹972. Guest has no checkout. End sharing and inspect the retained items. An earlier quote cannot authorize this cart. |
| 1:50–2:20 | Send “preview”. Read the address, ETA, quantities and total. Only if correct, type “yes” as a new turn. | Show PLACED. Leave the timeline open. A chat edit can already generate a preview. Always use the latest one. |
| 2:20–3:35 | Use the external client below while the order advances. | Show the same tools with a different identity. Return to chat to see status changes without refreshing. |
| 3:35–4:20 | Open My orders. If time permits, start a new chat and request “my usual”. Decline the new preview. | The simulator advances every 30 seconds, reaching delivery after about two minutes. The repeat request needs fresh consent. |

## External client

Run each line in the prepared Node REPL with a fresh evaluator account. The calls use the real hosted endpoint and create no order.

```js
;(await client.listTools()).tools.map(t => t.name)
await call('view_cart')
await call('add_to_cart',{dish_id:'D0001',quantity:1})
await call('set_cart_quantity',{dish_id:'D0001',quantity:2})
await call('view_cart')
;(await call('preview_order')).snapshot
await client.close()
```

Expect 12 names, an initially empty basket, ₹343 after add and a budget rejection at ₹686. Confirm only one item remains. Clear the shell token after exiting Node.

**If a step stalls**, explain what is pending and show the independent client. Wait for the request to finish, then inspect the cart and orders before any write. On a model timeout or wrong selection, use an empty basket and `add D0001`, followed by the Hinglish edit. These commands bypass inference. Type if speech is unavailable. If sharing fails, use the two-dosa total and explain the omitted step. If hosting fails, label any [saved screenshots](phase5.md), [group evidence](phase6.md) or [Inspector output](mcp-inspector.json) as historical. Never present them as a live result.
