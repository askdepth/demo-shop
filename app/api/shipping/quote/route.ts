import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  let body: { shippingMethod?: string; postalCode?: string; state?: string } = {};
  try {
    body = await request.json();
  } catch {
    // ignore empty body
  }

  const method = body.shippingMethod || 'standard';
  const quotes: Record<
    string,
    { carrier: string; estimatedDays: string; guaranteed: boolean }
  > = {
    standard: {
      carrier: 'USPS Ground Advantage',
      estimatedDays: '5–7 business days',
      guaranteed: false,
    },
    express: {
      carrier: 'FedEx 2Day Air',
      estimatedDays: '2–3 business days',
      guaranteed: true,
    },
    overnight: {
      carrier: 'UPS Next Day Air Saver',
      estimatedDays: 'Next business day by 3 PM',
      guaranteed: true,
    },
  };

  return NextResponse.json({
    success: true,
    shippingMethod: method,
    quote: quotes[method] ?? quotes.standard,
  });
}
