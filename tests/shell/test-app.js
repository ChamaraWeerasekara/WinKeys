// A tiny app for the shell test. Opens as many windows as its second argument says.
import Gtk from 'gi://Gtk?version=4.0';

const [id, count] = ARGV;
const app = new Gtk.Application({application_id: id});
app.connect('activate', () => {
    for (let i = 1; i <= Number(count); i++) {
        new Gtk.ApplicationWindow({
            application: app, title: `${id} ${i}`, default_width: 600, default_height: 400,
        }).present();
    }
});
app.run([]);
