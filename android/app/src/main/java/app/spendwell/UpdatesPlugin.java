package app.spendwell;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/** Lets the page see and steer {@link AppUpdate}. src/ui/updater.ts is the other end. */
@CapacitorPlugin(name = "Updates")
public class UpdatesPlugin extends Plugin {

    private AppUpdate updates;

    @Override
    public void load() {
        updates = AppUpdate.get(getContext());
        updates.setListener(() -> notifyListeners("change", view()));
    }

    @Override
    protected void handleOnResume() {
        updates.resume();
    }

    private JSObject view() {
        try {
            return JSObject.fromJSONObject(updates.view());
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    @PluginMethod
    public void view(PluginCall call) {
        call.resolve(view());
    }

    @PluginMethod
    public void check(PluginCall call) {
        updates.check(true);
        call.resolve();
    }

    @PluginMethod
    public void update(PluginCall call) {
        updates.update();
        call.resolve();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        updates.cancel();
        call.resolve();
    }

    @PluginMethod
    public void setAutomatic(PluginCall call) {
        updates.setAutomatic(Boolean.TRUE.equals(call.getBoolean("value")));
        call.resolve();
    }
}
