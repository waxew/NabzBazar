package io.github.mahdikgz.cryptomarket;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import org.json.JSONObject;
import java.text.NumberFormat;
import java.util.Iterator;
import java.util.Locale;

final class PriceAlerts {
    private static final String CHANNEL = "market_price_alerts";
    private static final int PERIODIC = 4101;
    private static final int CHECK_NOW = 4102;
    private static final int MAX_ALERTS = 30;

    private static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("price_alerts", Context.MODE_PRIVATE);
    }

    static synchronized JSONObject rules(Context context) {
        try { return new JSONObject(preferences(context).getString("rules", "{}")); }
        catch (Exception ignored) { return new JSONObject(); }
    }

    static boolean enabled(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "هشدار قیمت", NotificationManager.IMPORTANCE_DEFAULT));
        NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
        return manager.areNotificationsEnabled() && channel != null && channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    static synchronized boolean save(Context context, String payload) {
        if (payload == null || payload.length() > 1200) return false;
        try {
            JSONObject rule = new JSONObject(payload);
            if (!validRule(rule)) return false;
            String id = rule.getString("id");
            JSONObject current = rules(context);
            // New IDs make a check already in flight harmless when a rule is replaced.
            if (current.has(id) || current.length() >= MAX_ALERTS) return false;
            rule.remove("triggeredAt");
            rule.remove("triggeredPrice");
            current.put(id, rule);
            if (!persist(context, current)) return false;
            schedule(context, true);
            return true;
        } catch (Exception ignored) { return false; }
    }

    private static boolean validRule(JSONObject rule) throws Exception {
        String id = rule.getString("id");
        String key = rule.getString("coinId");
        String currency = rule.getString("currency");
        String direction = rule.getString("direction");
        String name = rule.getString("name");
        double target = rule.getDouble("target");
        String pair = rule.optString("pair");
        boolean validPair = "tmn-nobitex".equals(currency) ? pair.matches("[A-Z0-9]{1,24}IRT")
            : "tmn-wallex".equals(currency) ? pair.matches("[A-Z0-9]{1,24}TMN") : pair.isEmpty();
        return id.matches("[a-zA-Z0-9-]{1,70}") && key.matches("[a-z0-9_:-]{1,100}")
            && currency.matches("usd|eur|gbp|aed|tmn-nobitex|tmn-wallex") && direction.matches("above|below")
            && !name.isEmpty() && name.length() <= 100 && Double.isFinite(target) && target > 0 && target <= 1e18 && validPair;
    }

    static synchronized boolean mergeBackup(Context context, String payload) {
        if (payload == null || payload.length() > 40000) return false;
        try {
            JSONObject incoming = new JSONObject(payload);
            JSONObject current = rules(context);
            for (Iterator<String> keys = incoming.keys(); keys.hasNext();) {
                String id = keys.next();
                JSONObject rule = incoming.getJSONObject(id);
                if (!validRule(rule) || !id.equals(rule.getString("id")) || rule.optLong("createdAt") <= 0) return false;
                if (rule.has("triggeredAt") && (rule.optLong("triggeredAt") <= 0 || !Double.isFinite(rule.optDouble("triggeredPrice"))
                    || rule.optDouble("triggeredPrice") <= 0)) return false;
                if (!current.has(id)) current.put(id, rule);
            }
            if (current.length() > MAX_ALERTS || !persist(context, current)) return false;
            schedule(context, false);
            return true;
        } catch (Exception ignored) { return false; }
    }

    static synchronized void remove(Context context, String id) {
        JSONObject current = rules(context);
        current.remove(id);
        persist(context, current);
        schedule(context, false);
    }

    private static boolean persist(Context context, JSONObject rules) {
        return preferences(context).edit().putString("rules", rules.toString()).commit();
    }

    static synchronized boolean schedule(Context context, boolean now) {
        JSONObject current = rules(context);
        boolean active = false;
        for (Iterator<String> ids = current.keys(); ids.hasNext();) {
            JSONObject rule = current.optJSONObject(ids.next());
            if (rule != null && !rule.has("triggeredAt")) { active = true; break; }
        }
        JobScheduler scheduler = context.getSystemService(JobScheduler.class);
        if (!active) { scheduler.cancel(PERIODIC); scheduler.cancel(CHECK_NOW); return false; }
        ComponentName service = new ComponentName(context, PriceAlertJob.class);
        boolean ready = scheduler.getPendingJob(PERIODIC) != null
            || scheduler.schedule(new JobInfo.Builder(PERIODIC, service)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true).setPeriodic(JobInfo.getMinPeriodMillis()).build()) == JobScheduler.RESULT_SUCCESS;
        if (now && scheduler.getPendingJob(CHECK_NOW) == null) {
            ready = scheduler.schedule(new JobInfo.Builder(CHECK_NOW, service)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build()) == JobScheduler.RESULT_SUCCESS || ready;
        }
        return ready;
    }

    static boolean reached(String direction, double price, double target) {
        return Double.isFinite(price) && price > 0 && ("above".equals(direction) ? price >= target : price <= target);
    }

    static synchronized void evaluate(Context context, String id, double price) {
        JSONObject current = rules(context);
        JSONObject rule = current.optJSONObject(id);
        if (rule == null || rule.has("triggeredAt") || !reached(rule.optString("direction"), price, rule.optDouble("target"))
            || !enabled(context)) return;
        try {
            rule.put("triggeredAt", System.currentTimeMillis());
            rule.put("triggeredPrice", price);
            if (!persist(context, current)) return;
            notifyPrice(context, id, rule, price);
        } catch (Exception ignored) { }
    }

    private static void notifyPrice(Context context, String id, JSONObject rule, double price) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        String currency = rule.optString("currency");
        String source = "tmn-nobitex".equals(currency) ? "تومان · نوبیتکس"
            : "tmn-wallex".equals(currency) ? "تومان · والکس" : currency.toUpperCase(Locale.ROOT) + " · CoinGecko";
        NumberFormat amount = NumberFormat.getNumberInstance(new Locale("fa", "IR"));
        amount.setMaximumFractionDigits(10);
        String condition = "above".equals(rule.optString("direction")) ? "برابر یا بالاتر از " : "برابر یا پایین‌تر از ";
        String detail = amount.format(price) + " " + source + " · " + condition + amount.format(rule.optDouble("target"));
        Intent launch = new Intent(context, MainActivity.class).putExtra("showAlerts", true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent open = PendingIntent.getActivity(context, 1, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        int icon = context.getResources().getIdentifier("alert_icon", "drawable", context.getPackageName());
        manager.notify(id, 1, new Notification.Builder(context, CHANNEL)
            .setSmallIcon(icon).setContentTitle("هشدار قیمت " + rule.optString("name"))
            .setContentText(detail).setStyle(new Notification.BigTextStyle().bigText(detail))
            .setAutoCancel(true).setContentIntent(open).build());
    }
}
