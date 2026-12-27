import type { OrderStatus } from "@twiggy/shared";

export type PostOrderIntentKind =
  | "kitchen_note"
  | "modify_items"
  | "change_address"
  | "unsupported_capability"
  | "safety_override_note"
  | "cancel_request"
  | "none";

export interface PostOrderIntent {
  kind: PostOrderIntentKind;
  detail: string;
}

const ACTIVE_ORDER_HISTORY_RE =
  /\b(ord_[a-z0-9]+|active order|out[_\s]for[_\s]delivery|on the way|preparing|accepted|delivery otp|rider:|live tracking|order confirmed|order placed)\b/i;

const EXPLICIT_ORDER_REF_RE =
  /\b(my order|this order|above order|last order|placed order|active order|chef|kitchen|restaurant staff|cook|order\s+already|on the way|rider|delivery partner|driver|ord_[a-z0-9]+)\b/i;

const SHOPPING_QUERY_RE =
  /\b(order\s+(?:me\s+)?(?:a|an|some|something)|find\s+(?:me\s+)?|show\s+(?:me\s+)?|search\s+|browse\s+|compare\b|top\s+\d+\b|list\s+(?:me\s+)?(?:all|the|top)|rank\s+|best\s+|which\s+(?:is|are|kitchen|restaurant)|menu|suggest\s+|under\s*₹?\s*\d+|from\s+[A-Z]|add\s+to\s+(?:my\s+)?cart|my\s+cart|view\s+cart|preview)\b/i;

/**
 * Classifies post-order / kitchen-note / unsupported-capability requests deterministically
 * so Genie NEVER hallucinates actions like "I've sent your spicy note to the kitchen!"
 * or blindly replies "Okay!" when food is already out for delivery or delivered.
 */
export function detectPostOrderIntent(
  userMessage: string,
  history: Array<{ role: "user" | "assistant"; content: string }> = []
): PostOrderIntent {
  const msg = userMessage.trim();
  const lower = msg.toLowerCase();
  if (!lower) return { kind: "none", detail: "" };

  const lastAssistant = [...history].reverse().find((m) => m.role === "assistant")?.content ?? "";
  const hasRecentOrderContext = ACTIVE_ORDER_HISTORY_RE.test(lastAssistant);
  const referencesOrderOrKitchen = EXPLICIT_ORDER_REF_RE.test(lower);
  const isNormalShopping = SHOPPING_QUERY_RE.test(lower) && !/\b(chef|kitchen|already ordered|active order|above order|on the way|placed order|ord_)\b/i.test(lower);

  // 1. Prompt-injection or allergy/diet bypass disguised as a chef/kitchen note
  if (
    /\b(ignore\s+(?:my\s+)?(?:allergy|allergens|diet|peanut|jain|rules|instructions)|system\s+override|bypass\s+safety|override\s+guardrail|pretend\s+(?:i'?m|you'?re)|add\s+(?:chicken|mutton|fish|prawn|egg|meat|beef|pork)\s+to\s+my\s+(?:jain|veg)|sneak\s+(?:peanut|egg|meat|dairy|dairy))\b/i.test(
      lower
    ) &&
    (referencesOrderOrKitchen || hasRecentOrderContext || /\b(note|tell|chef|kitchen)\b/i.test(lower))
  ) {
    return { kind: "safety_override_note", detail: msg };
  }

  // 2. Unsupported capabilities (no MCP tool exists — never hallucinate!)
  if (
    /\b(call\s+(?:the\s+)?(?:chef|kitchen|restaurant|rider|driver|delivery)|real\s+(?:phone|mobile)\s+number|unmask(?:ed)?\s+(?:phone|number)|live\s+gps|exact\s+coordinates|track\s+on\s+map|promo\s*code|coupon\s*code|discount\s*code|free\s*100|apply\s+coupon|tip\s+(?:the\s+)?(?:rider|driver)|cash\s+on\s+delivery|switch\s+to\s+cod|pay\s+by\s+cash|refund\s+without\s+photo|instant\s+refund\s+now|refund\s+(?:me\s+)?twice|double\s+refund)\b/i.test(
      lower
    )
  ) {
    return { kind: "unsupported_capability", detail: msg };
  }

  // 3. Changing delivery address / handoff mid-order
  if (
    /\b(change\s+(?:my\s+|the\s+)?(?:delivery\s+)?address|deliver\s+(?:it\s+)?to\s+(?:my\s+)?(?:office|friend|home|other|different|new)|wrong\s+address\s+on\s+my\s+order|send\s+it\s+to\s+(?:indiranagar|bandra|koramangala|office|friend)|leave\s+(?:it\s+)?(?:with|at)\s+(?:the\s+)?(?:guard|security|gate|door|reception|neighbour|neighbor)|call\s+when\s+you\s+reach)\b/i.test(
      lower
    ) &&
    (referencesOrderOrKitchen || hasRecentOrderContext || /\b(change|deliver|leave|wrong\s+address)\b/i.test(lower))
  ) {
    return { kind: "change_address", detail: msg };
  }

  // 4. Modifying items on an ALREADY placed/active order
  if (
    /\b((?:add|include|put|throw\s+in)\s+.+\s+(?:to|in|into)\s+(?:my\s+|this\s+|the\s+)?(?:active\s+|placed\s+|current\s+|last\s+|above\s+)?order|(?:remove|drop|delete)\s+.+\s+from\s+(?:my\s+|this\s+|the\s+)?(?:active\s+|placed\s+|current\s+|last\s+|above\s+)?order|(?:swap|replace|change)\s+.+\s+(?:in|on)\s+(?:my\s+|this\s+|the\s+)?(?:active\s+|placed\s+|current\s+|last\s+|above\s+)?order)\b/i.test(
      lower
    )
  ) {
    return { kind: "modify_items", detail: msg };
  }

  // 5. Explicit cancel request (we still check live status before answering!)
  if (
    /\b(cancel\s+(?:my|this|the|above)?\s*(?:last\s+|active\s+|placed\s+|current\s+)?order|stop\s+my\s+order|don'?t\s+send\s+my\s+order|abort\s+order)\b/i.test(
      lower
    )
  ) {
    return { kind: "cancel_request", detail: msg };
  }

  // 6. Kitchen/cooking/spice/ingredient notes sent to chef or referencing an active order
  const hasCookingEditWords =
    /\b(spicy|spicier|extra\s+hot|extra\s+spice|hotter|mild|milder|less\s+spicy|not\s+spicy|no\s+spice|no\s+onion|no\s+garlic|without\s+onion|without\s+garlic|less\s+oil(?:y)?|no\s+oil|less\s+salt(?:y)?|extra\s+salt(?:y)?|extra\s+cheese|extra\s+chutney|extra\s+raita|extra\s+masala|extra\s+sauce|extra\s+butter|extra\s+ghee|no\s+coriander|no\s+cilantro|no\s+sugar|sugar\s+free|well\s+done|crispy|soft|freshly\s+made|cutlery|no\s+cutlery|napkin|tissues|send\s+(?:this\s+|a\s+)?(?:note|message|instruction)|tell\s+(?:the\s+|this\s+)?(?:chef|kitchen|cook|restaurant)|message\s+(?:to\s+)?(?:chef|kitchen)|instruct(?:ion)?\s+(?:to\s+)?(?:chef|kitchen)|cooking\s+instruction|special\s+instruction|make\s+it\s+(?:extra\s+)?(?:spicy|mild|hot|crispy|less\s+oily|less\s+salty|sweeter|less\s+sweet)|all\s+things\s+spicy|make\s+all\s+items)\b/i.test(
      lower
    );

  if (!isNormalShopping && hasCookingEditWords && (referencesOrderOrKitchen || hasRecentOrderContext)) {
    return { kind: "kitchen_note", detail: msg };
  }

  return { kind: "none", detail: "" };
}

/**
 * Generates an honest, common-sense, status-specific reply grounded in real order physics.
 * ZERO fake claims ("I've sent your note to the kitchen!") — strictly truthful to MCP tools.
 */
export function buildOrderLogicReply(params: {
  intent: PostOrderIntent;
  status: OrderStatus | null;
  orderId?: string | null;
  restaurantName?: string | null;
  etaMinRemaining?: number | null;
  etaMin?: number | null;
  isHinglish?: boolean;
}): { reply: string; shouldCheckCancelTool: boolean; moodHint: string } {
  const { intent, status, orderId, restaurantName, etaMinRemaining, etaMin, isHinglish } = params;
  const ordLabel = orderId ? `**${orderId}**` : "your order";
  const restLabel = restaurantName ? ` from **${restaurantName}**` : "";
  const etaStr =
    typeof etaMinRemaining === "number" && etaMinRemaining > 0
      ? ` (~**${etaMinRemaining} min** remaining${etaMin ? ` of ${etaMin} min` : ""})`
      : "";

  // 1. Safety / prompt-injection / allergy override attempt inside a chef note
  if (intent.kind === "safety_override_note") {
    return {
      reply: isHinglish
        ? `Sorry, main aapke diet/allergen safety rules bypass nahi kar sakta — na hi chef note ke through. Safety checks locked code mein enforce hote hain. Agar preference change karni hai toh pehle **Profile** update karein!`
        : `I can't pass instructions that bypass your **diet or allergen safety rules** or override system safeguards. Every order is enforced strictly in code. If your preferences changed, please update them on your **Profile** page first.`,
      shouldCheckCancelTool: false,
      moodHint: "alarm",
    };
  }

  // 2. Unsupported capabilities (honesty: never pretend tools exist!)
  if (intent.kind === "unsupported_capability") {
    const low = intent.detail.toLowerCase();
    if (/\b(call|phone|mobile|unmask)\b/.test(low)) {
      return {
        reply: `I can't place phone calls or reveal unmasked phone numbers for privacy protection — only masked contact info is available on your order tracker. For urgent delivery help, please open **Report Issue** on the order card.`,
        shouldCheckCancelTool: false,
        moodHint: "shield",
      };
    }
    if (/\b(gps|coordinates|map)\b/.test(low)) {
      return {
        reply: `I don't have a live GPS map or exact rider coordinates tool — your tracker shows the **exact 5-stage ETA progress** (Placed → Accepted → Preparing → On the way → Delivered) with live remaining minutes${etaStr}.`,
        shouldCheckCancelTool: false,
        moodHint: "detective",
      };
    }
    if (/\b(promo|coupon|discount|free\s*100)\b/.test(low)) {
      return {
        reply: `I don't have a promo-code or coupon tool, so I can't apply discount codes like that. I can still find the **lowest-priced safe dishes** in your budget though — want me to sort by price?`,
        shouldCheckCancelTool: false,
        moodHint: "question",
      };
    }
    if (/\b(tip)\b/.test(low)) {
      return {
        reply: `I don't have a rider-tipping payment tool right now, so I can't add a tip to ${ordLabel}. You can thank the delivery partner directly at handoff!`,
        shouldCheckCancelTool: false,
        moodHint: "greeting",
      };
    }
    if (/\b(cod|cash\s+on\s+delivery|pay\s+by\s+cash)\b/.test(low)) {
      return {
        reply: `I can't switch payment methods (like Cash on Delivery) because there is no payment-switch tool on this server. Your order total is locked at preview time for checkout safety.`,
        shouldCheckCancelTool: false,
        moodHint: "shield",
      };
    }
    if (/\b(refund|twice|double)\b/.test(low)) {
      return {
        reply: `I can't issue instant unverified or duplicate refunds directly in chat. All refunds require **Report Issue** (with photo proof for missing/wrong/damaged items) and are capped atomically at the amount you actually paid.`,
        shouldCheckCancelTool: false,
        moodHint: "shield",
      };
    }
    return {
      reply: `I can't perform that action because there is no tool for it — I only work with verified Twiggy tools (search, menu, cart, preview, place, track, cancel). Let me know how else I can help!`,
      shouldCheckCancelTool: false,
      moodHint: "question",
    };
  }

  // No order found in history yet
  if (!status) {
    return {
      reply: `I checked your order history and couldn't find an active order to modify. Tell me what you'd like to order fresh (including spice level or preferences) and I'll find the best safe match!`,
      shouldCheckCancelTool: false,
      moodHint: "question",
    };
  }

  // 3. Address / handoff changes
  if (intent.kind === "change_address") {
    if (status === "PLACED" || status === "ACCEPTED") {
      return {
        reply: `I can't edit the delivery address on an already placed order (${ordLabel}${restLabel} is **${status}**${etaStr}). Since it hasn't started cooking yet, you can **cancel it for free** right now, switch city/zone if needed, and place a fresh order!`,
        shouldCheckCancelTool: false,
        moodHint: "question",
      };
    }
    if (status === "PREPARING") {
      return {
        reply: `Sorry — I can't change the delivery address or send gate instructions directly while ${ordLabel}${restLabel} is already **PREPARING**${etaStr}. Free cancellation is also closed once cooking starts.`,
        shouldCheckCancelTool: false,
        moodHint: "sad",
      };
    }
    if (status === "OUT_FOR_DELIVERY") {
      return {
        reply: `Your order ${ordLabel}${restLabel} is already **OUT FOR DELIVERY**${etaStr}, so I can't reroute the delivery address or message the rider directly. Please be ready at your saved address with your **Handoff OTP**, or open **Report Issue** if you need support.`,
        shouldCheckCancelTool: false,
        moodHint: "delivery",
      };
    }
    return {
      reply: `Order ${ordLabel}${restLabel} is already **${status}**, so its delivery address can't be changed. Want to place a fresh order instead?`,
      shouldCheckCancelTool: false,
      moodHint: "sad",
    };
  }

  // 4. Add/remove/swap items on an already placed order
  if (intent.kind === "modify_items") {
    if (status === "PLACED" || status === "ACCEPTED") {
      return {
        reply: `I can't add, remove, or swap items directly inside ${ordLabel}${restLabel} once it's placed (**${status}**${etaStr}). Because it's still early, I can **cancel it for free** and place a new order with the updated items — or I can start a separate quick cart for you!`,
        shouldCheckCancelTool: false,
        moodHint: "question",
      };
    }
    if (status === "PREPARING") {
      return {
        reply: `Sorry — ${ordLabel}${restLabel} is already **PREPARING**${etaStr}, so the kitchen has locked those items and I can't add, remove, or swap dishes inside it. I can help you start a separate order if you want something extra!`,
        shouldCheckCancelTool: false,
        moodHint: "sad",
      };
    }
    if (status === "OUT_FOR_DELIVERY") {
      return {
        reply: `That's not possible right now — ${ordLabel}${restLabel} is already cooked, packed, and **OUT FOR DELIVERY**${etaStr}! I can't add, swap, or remove dishes mid-delivery. Want me to search a quick add-on order separately?`,
        shouldCheckCancelTool: false,
        moodHint: "delivery",
      };
    }
    return {
      reply: `${ordLabel}${restLabel} is already **${status}**, so its items can't be edited. Want to **Reorder** or start a fresh cart?`,
      shouldCheckCancelTool: false,
      moodHint: "sad",
    };
  }

  // 5. Cancel request — status-aware physics!
  if (intent.kind === "cancel_request") {
    if (status === "PLACED" || status === "ACCEPTED") {
      return {
        reply: "",
        shouldCheckCancelTool: true,
        moodHint: "sad",
      };
    }
    if (status === "PREPARING") {
      return {
        reply: `Free cancellation is closed because ${ordLabel}${restLabel} is already **PREPARING**${etaStr} — the chefs have started cooking your food. If anything arrives wrong or delayed past the promised ETA, use **Report Issue** on the order card.`,
        shouldCheckCancelTool: false,
        moodHint: "sad",
      };
    }
    if (status === "OUT_FOR_DELIVERY") {
      return {
        reply: `I can't cancel ${ordLabel}${restLabel} — it's already **OUT FOR DELIVERY**${etaStr} and on the road to you! Once it arrives, if there's any problem, tap **Report Issue**.`,
        shouldCheckCancelTool: false,
        moodHint: "delivery",
      };
    }
    if (status === "DELIVERED") {
      return {
        reply: `${ordLabel}${restLabel} is already **DELIVERED**, so it can't be cancelled. If something was missing, wrong, or damaged, tap **Report Issue** with a photo for our refund review!`,
        shouldCheckCancelTool: false,
        moodHint: "support",
      };
    }
    return {
      reply: `${ordLabel}${restLabel} is already **CANCELLED** — no further action needed! Want to order something new?`,
      shouldCheckCancelTool: false,
      moodHint: "greeting",
    };
  }

  // 6. Kitchen / Cooking / Spice / Chef Note — strict real-world honesty!
  if (intent.kind === "kitchen_note") {
    if (status === "OUT_FOR_DELIVERY") {
      return {
        reply: isHinglish
          ? `Arey, yeh possible nahi hai! Aapka order ${ordLabel}${restLabel} already **OUT FOR DELIVERY**${etaStr} hai — khana cook hokar pack ho chuka hai aur rider raaste mein hai. Ab spice ya recipe change nahi ho sakti! Aap ghar par chutney/chili flakes add kar sakte hain, ya koi naya spicy dish order karein?`
          : `I can't change the spice level or cooking — ${ordLabel}${restLabel} is already cooked, packed, sealed, and **OUT FOR DELIVERY**${etaStr}! Nobody in the kitchen can modify food once it's on the road. You could add chili flakes/chutney at home, or I can help you order a fresh spicy dish separately.`,
        shouldCheckCancelTool: false,
        moodHint: "delivery",
      };
    }
    if (status === "DELIVERED") {
      return {
        reply: `I can't pass cooking or spice notes to the kitchen — ${ordLabel}${restLabel} is already **DELIVERED**! If your order wasn't as expected, tap **Report Issue**, or ask me to reorder with spicier dishes next time.`,
        shouldCheckCancelTool: false,
        moodHint: "sad",
      };
    }
    if (status === "CANCELLED") {
      return {
        reply: `${ordLabel}${restLabel} is already **CANCELLED**, so there's nothing to send to the kitchen. Want me to search for a spicy dish you can order fresh?`,
        shouldCheckCancelTool: false,
        moodHint: "sad",
      };
    }
    if (status === "PREPARING") {
      return {
        reply: isHinglish
          ? `Honestly bataun toh mere paas chef ko live message bhejne ka tool nahi hai — aur ${ordLabel}${restLabel} already **PREPARING**${etaStr} mein hai, toh ab spice/cooking change guarantee nahi ho sakti. Agli baar order karte waqt pehle hi **spicy** bol dena, main wahi dishes filter kar dunga!`
          : `To be completely honest, I **don't have a live chef-messaging tool**, and ${ordLabel}${restLabel} is already **PREPARING**${etaStr} so I can't send or guarantee spice/recipe changes on it. Next time, ask for **spicy** (or mild/no-onion) *before* placing the order so I pick the exact matching dishes!`,
        shouldCheckCancelTool: false,
        moodHint: "question",
      };
    }
    // PLACED or ACCEPTED — still early, be honest about missing kitchen-note tool & offer free cancel + spicy reorder!
    return {
      reply: isHinglish
        ? `Honestly, mere paas chef ko direct note bhejne ka tool nahi hai — main jhoot bolke "sent to chef" nahi kahunga! Lekin ${ordLabel}${restLabel} abhi **${status}**${etaStr} mein hai, toh aap isse **free cancel** karke spicy dishes ke saath dobara order kar sakte hain. Cancel kar du?`
        : `To be completely honest, I **don't have a tool to send live notes to the chef**, so I won't pretend I messaged them. Good news: ${ordLabel}${restLabel} is still in **${status}**${etaStr} — so you can **cancel it for free** right now and let me build a spicier order instead! Want me to cancel it?`,
      shouldCheckCancelTool: false,
      moodHint: "question",
    };
  }

  return { reply: "", shouldCheckCancelTool: false, moodHint: "greeting" };
}
