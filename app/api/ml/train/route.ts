import { NextRequest, NextResponse } from 'next/server';
import { trainAllModels } from '@/lib/ml/classifier-service';
import type { TrainingSample } from '@/lib/types';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const reviewerSamples: TrainingSample[] = Array.isArray(body.reviewerSamples)
      ? body.reviewerSamples.slice(0, 500)
      : [];

    const { evaluations, serialized } = trainAllModels(reviewerSamples);

    return NextResponse.json({
      trainedAt: serialized.trainedAt,
      sampleCount: serialized.sampleCount,
      syntheticCount: serialized.syntheticCount,
      reviewerCount: serialized.reviewerCount,
      evaluations,
      serializedModelJson: serialized,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Model training failed.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
