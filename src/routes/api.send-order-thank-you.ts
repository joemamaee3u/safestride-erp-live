import { createFileRoute } from "@tanstack/react-router";

const COUPON_RECIPIENT = "boston21@byu.edu";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function json(data: Record<string, unknown>, status = 200) {
  return Response.json(data, { status });
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export const Route = createFileRoute("/api/send-order-thank-you")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = request.headers.get("authorization") ?? "";
        const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
        if (!accessToken) return json({ error: "Staff sign-in required." }, 401);

        const body = (await request.json().catch(() => null)) as { orderId?: unknown } | null;
        const orderId = typeof body?.orderId === "string" ? body.orderId : "";
        if (!UUID_PATTERN.test(orderId)) return json({ error: "A valid sales order is required." }, 400);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const admin = supabaseAdmin as any;
        const { data: userData, error: userError } = await admin.auth.getUser(accessToken);
        const user = userData?.user;
        if (userError || !user) return json({ error: "Staff session expired. Sign in again." }, 401);

        const { data: role, error: roleError } = await admin
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .limit(1)
          .maybeSingle();
        if (roleError || !role) return json({ error: "Staff access required." }, 403);

        const { data: order, error: orderError } = await admin
          .from("erp_sales_orders")
          .select("id, order_number, status, fulfilled_at")
          .eq("id", orderId)
          .maybeSingle();
        if (orderError || !order) return json({ error: "Sales order not found." }, 404);
        if (!order.fulfilled_at || !["fulfilled", "closed"].includes(order.status)) {
          return json({ error: "The sales order must be fulfilled before the email is sent." }, 409);
        }

        const resendApiKey = process.env["RESEND_API_KEY"];
        if (!resendApiKey) {
          return json({ error: "Coupon email is ready, but RESEND_API_KEY has not been configured." }, 503);
        }

        const origin = new URL(request.url).origin;
        const couponImage = new URL("/ier-lindt-promo-email.jpg", origin).toString();
        const shopUrl = new URL("/shop", origin).toString();
        const orderNumber = escapeHtml(order.order_number);
        const from = process.env["RESEND_FROM_EMAIL"] ?? "IER Outdoor Gear <onboarding@resend.dev>";

        const resendResponse = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": `ier-sales-order/${orderId}`,
          },
          body: JSON.stringify({
            from,
            to: [COUPON_RECIPIENT],
            subject: "Thanks for shopping with us!",
            text: `A little treat for the trail...\n\nYour IER order #${order.order_number} has been fulfilled.\n\nRedeem code: FoldWright\n\nShop: ${shopUrl}`,
            html: `
              <div style="margin:0 auto;max-width:640px;padding:28px 18px;font-family:Arial,Helvetica,sans-serif;color:#0d1b2a;background:#fffaf4">
                <p style="margin:0 0 18px;font-size:22px;font-weight:700">A little treat for the trail...</p>
                <p style="margin:0 0 22px;font-size:16px;line-height:1.5">Your IER order #${orderNumber} has been fulfilled.</p>
                <a href="${shopUrl}" style="display:block;text-decoration:none">
                  <img src="cid:ier-lindt-promo" alt="IER coupon for free Lindt chocolates with your next purchase" style="display:block;width:100%;height:auto;border:0;border-radius:18px" />
                </a>
              </div>
            `,
            attachments: [
              {
                path: couponImage,
                filename: "ier-lindt-promo-email.jpg",
                content_id: "ier-lindt-promo",
              },
            ],
          }),
        });

        const resendResult = (await resendResponse.json().catch(() => null)) as { id?: string; message?: string } | null;
        if (!resendResponse.ok) {
          console.error("Resend coupon email failed", resendResponse.status, resendResult);
          return json({ error: resendResult?.message ?? "The coupon email could not be sent." }, 502);
        }

        return json({ sent: true, emailId: resendResult?.id ?? null, recipient: COUPON_RECIPIENT });
      },
    },
  },
});

