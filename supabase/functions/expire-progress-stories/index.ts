// Removes expired progress story images and rows. Called every minute by pg_cron.
// Deploy with `supabase functions deploy expire-progress-stories --no-verify-jwt`.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

Deno.serve(async (request) => {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });

    const secret = Deno.env.get('STORY_CLEANUP_SECRET');
    if (!secret || request.headers.get('x-cron-secret') !== secret) {
        return new Response('Forbidden', { status: 403 });
    }

    const now = new Date().toISOString();
    const { data: stories, error } = await db.from('progress_stories')
        .select('id, image_path')
        .lte('expires_at', now)
        .order('expires_at')
        .limit(100);
    if (error) {
        console.error('Could not load expired stories:', error.message);
        return new Response('Could not load expired stories', { status: 500 });
    }

    let removed = 0;
    const failures: string[] = [];
    for (const story of stories ?? []) {
        const { error: storageError } = await db.storage.from('progress-stories').remove([story.image_path]);
        if (storageError) {
            console.error('Could not remove expired story image:', story.id, storageError.message);
            failures.push(story.id);
            continue;
        }

        const { error: deleteError } = await db.from('progress_stories')
            .delete()
            .eq('id', story.id)
            .lte('expires_at', now);
        if (deleteError) {
            console.error('Could not delete expired story:', story.id, deleteError.message);
            failures.push(story.id);
            continue;
        }
        removed += 1;
    }

    if (failures.length) {
        return Response.json({ removed, failures: failures.length }, { status: 500 });
    }
    return Response.json({ removed });
});
