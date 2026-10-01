// The rail on the tool, friends and social pages: log out, the admin link and
// a badge when a friend request is waiting. The profile-site pages do this in
// their own scripts.
(function () {
    const db = window.broteinSupabase;
    const logout = document.getElementById('logoutBtn');
    if (!logout) return;

    logout.addEventListener('click', function () {
        localStorage.removeItem('brotein_current_user');
        const done = db ? db.auth.signOut() : Promise.resolve();
        done.finally(() => { window.location.href = 'index.html'; });
    });

    async function decorate() {
        if (!db) return;
        const { data: { session } } = await db.auth.getSession();
        if (!session) return;
        const [me, requests] = await Promise.all([
            db.from('profiles').select('is_admin, package').eq('id', session.user.id).maybeSingle(),
            db.rpc('my_friend_requests')
        ]);
        if (me.data && me.data.is_admin) document.getElementById('adminLink').style.display = '';
        if (String(me.data && me.data.package || 'FREE').toUpperCase() !== 'PREMIUM') document.getElementById('upgradeLink').style.display = '';
        const incoming = (requests.data || []).filter((r) => r.direction === 'incoming').length;
        if (incoming) document.getElementById('messagesLink').insertAdjacentHTML('beforeend', `<span class="tag">${incoming}</span>`);
    }

    decorate().catch(() => {});
})();
