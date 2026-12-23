// Tiny Todo with the 11 deliberate bugs of demo-app/App.js FIXED, everything else alike.
// The evaluation (eval/README.md) runs the testers on it too: a report of one of the 11
// bugs on this app is a false alarm. Keep both apps in step, and never add a bug here.
import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { FlatList, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useColorScheme } from 'react-native';

const SEED = ['Buy apples', 'Call the plumber', 'Pay the rent', 'Book the dentist'];

function SignUp({ onDone, dark }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const submit = () => {
    // FIX 1: "+", capitals and sub-domains are accepted. FIX 2: each error says what to change
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address, like name@example.com');
      return;
    }
    if (password.length < 8) {
      setError('Your password needs at least 8 characters');
      return;
    }
    onDone(name.trim() || 'friend');
  };

  return (
    // FIX 4: the form scrolls above the keyboard, and "Continue" follows the last field
    <KeyboardAvoidingView style={[styles.screen, dark && styles.screenDark]} behavior="padding">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
        <Text style={styles.title}>Create your account</Text>
        <TextInput style={styles.input} placeholder="Name" value={name} onChangeText={setName} />
        <TextInput style={styles.input} placeholder="Email" value={email} onChangeText={setEmail}
          autoCapitalize="none" keyboardType="email-address" />
        <TextInput style={styles.input} placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry />
        {/* FIX 3: the password rule is on screen from the start */}
        <Text style={styles.count}>At least 8 characters</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable style={styles.continue} onPress={submit} accessibilityRole="button">
          <Text style={styles.continueText}>Continue</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Home({ name, dark }) {
  const [tasks, setTasks] = useState(SEED.map((title, i) => ({ id: String(i), title })));
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [hint, setHint] = useState('');
  const [deleted, setDeleted] = useState(null);

  // FIX 5: search ignores case
  const shown = tasks.filter((t) => t.title.toLowerCase().includes(query.trim().toLowerCase()));
  const add = () => {
    // FIX 6: an empty task is refused, with a reason
    if (!draft.trim()) {
      setHint('Type a task first');
      return;
    }
    setTasks([...tasks, { id: String(Date.now()), title: draft.trim() }]);
    setDraft('');
    setHint('');
  };
  const remove = (item) => {
    setDeleted({ item, index: tasks.indexOf(item) });
    setTasks(tasks.filter((t) => t.id !== item.id));
  };
  const undo = () => {
    setTasks([...tasks.slice(0, deleted.index), deleted.item, ...tasks.slice(deleted.index)]);
    setDeleted(null);
  };

  // An element, not a component: a component would be mounted again on each key and lose the focus
  const top = (
    <View>
      {/* FIX 7: the header grows with the text */}
      <View>
        <Text style={styles.title}>Hi {name}, here are your tasks for today and tomorrow</Text>
      </View>
      {/* FIX 8: singular */}
      <Text style={styles.count}>{shown.length} {shown.length === 1 ? 'task' : 'tasks'}</Text>
      <TextInput style={styles.input} placeholder="Search" value={query} onChangeText={setQuery} />
      <View style={styles.row}>
        <TextInput style={[styles.input, { flex: 1 }]} placeholder="New task" value={draft} onChangeText={setDraft} />
        <Pressable style={styles.add} onPress={add} accessibilityRole="button">
          <Text style={styles.continueText}>Add</Text>
        </Pressable>
      </View>
      {hint ? <Text style={styles.error}>{hint}</Text> : null}
      {deleted ? (
        <View style={styles.undo}>
          <Text style={[styles.taskText, dark && styles.taskTextDark]}>Deleted "{deleted.item.title}"</Text>
          <Pressable style={styles.target} onPress={undo} accessibilityRole="button">
            <Text style={[styles.undoText, dark && styles.undoTextDark]}>Undo</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  return (
    <KeyboardAvoidingView style={[styles.screen, dark && styles.screenDark]} behavior="padding">
      <FlatList
        data={shown}
        keyExtractor={(t) => t.id}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={top}
        // FIX 9: an empty list says why it is empty
        ListEmptyComponent={
          <Text style={styles.count}>{tasks.length ? 'No task matches your search' : 'No tasks yet. Add your first one above.'}</Text>
        }
        renderItem={({ item }) => (
          <View style={styles.task}>
            {/* FIX 10: light text in dark mode */}
            <Text style={[styles.taskText, dark && styles.taskTextDark]}>{item.title}</Text>
            {/* FIX 11: a 48-pt target, and Undo after a delete */}
            <Pressable style={styles.target} onPress={() => remove(item)} accessibilityRole="button"
              accessibilityLabel={`Delete ${item.title}`}>
              <Text style={[styles.delete, dark && styles.taskTextDark]}>✕</Text>
            </Pressable>
          </View>
        )}
      />
    </KeyboardAvoidingView>
  );
}

export default function App() {
  const dark = useColorScheme() === 'dark';
  const [name, setName] = useState(null);
  return (
    <>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {name ? <Home name={name} dark={dark} /> : <SignUp onDone={setName} dark={dark} />}
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fafaf7', paddingTop: 64, paddingHorizontal: 20 },
  screenDark: { backgroundColor: '#111' },
  form: { paddingBottom: 40 },
  title: { fontSize: 24, fontWeight: '600', color: '#888', marginBottom: 16 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, padding: 12, marginBottom: 12, fontSize: 16, color: '#888' },
  error: { color: '#c0392b', marginBottom: 12 },
  continue: { marginTop: 8, backgroundColor: '#2f6f4f', borderRadius: 12, padding: 16, alignItems: 'center' },
  continueText: { color: '#fff', fontSize: 17, fontWeight: '600' },
  count: { color: '#888', marginBottom: 8 },
  row: { flexDirection: 'row', gap: 8 },
  add: { backgroundColor: '#2f6f4f', borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center', marginBottom: 12 },
  undo: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  undoText: { color: '#2f6f4f', fontSize: 17, fontWeight: '600' },
  undoTextDark: { color: '#7fd0a6' },
  task: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: '#ddd' },
  taskText: { flex: 1, fontSize: 17, color: '#222' },
  taskTextDark: { color: '#eee' },
  target: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  delete: { fontSize: 20, color: '#555' },
});
