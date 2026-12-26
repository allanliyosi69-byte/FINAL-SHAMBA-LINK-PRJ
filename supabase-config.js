// Add your Supabase project URL and publishable key here.
// This browser file must contain only the publishable key, never a secret key.
window.SHAMBA_SUPABASE_CONFIG = {
    url: "https://bbgvpspexaspqpuglrht.supabase.co",
    publishableKey: "sb_publishable_qNjwRmUzTFD1hpSV42rzfw_whvSkYe_"
};

window.SHAMBA_SUPABASE_CLIENT = null;

if (
    window.supabase &&
    window.SHAMBA_SUPABASE_CONFIG.url &&
    window.SHAMBA_SUPABASE_CONFIG.publishableKey
) {
    window.SHAMBA_SUPABASE_CLIENT = window.supabase.createClient(
        window.SHAMBA_SUPABASE_CONFIG.url,
        window.SHAMBA_SUPABASE_CONFIG.publishableKey
    );
}
