import React, { useState, useEffect, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  Modal,
  Switch,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
  Clipboard,
  ImageBackground,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEYS = {
  NOTES: '@notizen_app_notes_v1',
  THEME: '@notizen_app_dark_mode_v1',
  CATEGORIES: '@notizen_app_categories_v1',
};

const CATEGORY_COLORS = [
  '#0EA5E9',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#8B5CF6',
  '#14B8A6',
  '#F97316',
];

const LIGHT_THEME = {
  mode: 'light',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceSecondary: '#F1F5F9',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  border: '#E2E8F0',
  accent: '#4F46E5',
  accentText: '#FFFFFF',
  danger: '#EF4444',
  pinBg: '#EEF2FF',
};

const DARK_THEME = {
  mode: 'dark',
  background: '#0B1120',
  surface: '#1E293B',
  surfaceSecondary: '#0F172A',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#64748B',
  border: '#334155',
  accent: '#6366F1',
  accentText: '#FFFFFF',
  danger: '#F87171',
  pinBg: '#312E81',
};

function NotizenApp() {
  const [notes, setNotes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [isDarkMode, setIsDarkMode] = useState(false); // Standardmäßig Hellmodus
  const [isLoading, setIsLoading] = useState(true);

  // Filter & Suche
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  // Editor-Modal State
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState('');
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [notePinned, setNotePinned] = useState(false);

  // Einstellungs-Modal State
  const [settingsVisible, setSettingsVisible] = useState(false);

  const theme = isDarkMode ? DARK_THEME : LIGHT_THEME;

  useEffect(() => {
    loadAppData();
  }, []);

  const loadAppData = async () => {
    try {
      const [storedNotes, storedTheme, storedCategories] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.NOTES),
        AsyncStorage.getItem(STORAGE_KEYS.THEME),
        AsyncStorage.getItem(STORAGE_KEYS.CATEGORIES),
      ]);

      if (storedNotes !== null) {
        const parsedNotes = JSON.parse(storedNotes);
        if (Array.isArray(parsedNotes)) {
          setNotes(parsedNotes);
        }
      }

      if (storedTheme !== null) {
        setIsDarkMode(JSON.parse(storedTheme) === true);
      } else {
        setIsDarkMode(false);
      }

      if (storedCategories !== null) {
        const parsedCategories = JSON.parse(storedCategories);
        if (Array.isArray(parsedCategories)) {
          setCategories(parsedCategories);
        }
      }
    } catch (error) {
      Alert.alert('Speicherfehler', 'Gespeicherte Daten konnten nicht geladen werden.');
    } finally {
      setIsLoading(false);
    }
  };

  const persistNotes = async (updatedNotes) => {
    setNotes(updatedNotes);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.NOTES, JSON.stringify(updatedNotes));
    } catch (error) {
      Alert.alert('Fehler', 'Die Notiz konnte nicht dauerhaft gespeichert werden.');
    }
  };

  const persistCategories = async (updatedCategories) => {
    setCategories(updatedCategories);
    try {
      await AsyncStorage.setItem(
        STORAGE_KEYS.CATEGORIES,
        JSON.stringify(updatedCategories)
      );
    } catch (error) {
      Alert.alert('Fehler', 'Die Kategorie konnte nicht gespeichert werden.');
    }
  };

  const handleToggleDarkMode = async (value) => {
    setIsDarkMode(value);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.THEME, JSON.stringify(value));
    } catch (error) {
      // UI bleibt aktualisiert
    }
  };

  // Manuell eingegebene Kategorie hinzufügen und direkt auswählen
  const handleAddCustomCategory = async () => {
    const trimmed = customCategoryInput.trim();
    if (!trimmed) return;

    const existing = categories.find(
      (c) => c.label.toLowerCase() === trimmed.toLowerCase()
    );

    if (existing) {
      setNoteCategory(existing.id);
      setCustomCategoryInput('');
      return;
    }

    const newId =
      trimmed
        .toLowerCase()
        .replace(/[^a-z0-9äöüß]+/gi, '_')
        .replace(/^_|_$/g, '') || `cat_${Date.now()}`;

    const uniqueId = categories.some((c) => c.id === newId)
      ? `${newId}_${Date.now()}`
      : newId;

    const color = CATEGORY_COLORS[categories.length % CATEGORY_COLORS.length];
    const newCat = { id: uniqueId, label: trimmed, color };

    await persistCategories([...categories, newCat]);
    setNoteCategory(uniqueId);
    setCustomCategoryInput('');
  };

  // Notiz in die Zwischenablage kopieren
  const handleCopyNote = (title, content) => {
    const cleanTitle = (title || '').trim();
    const cleanContent = (content || '').trim();
    const textToCopy =
      cleanTitle && cleanContent
        ? `${cleanTitle}\n\n${cleanContent}`
        : cleanTitle || cleanContent;

    if (!textToCopy) {
      Alert.alert('Hinweis', 'Diese Notiz enthält keinen kopierbaren Text.');
      return;
    }

    Clipboard.setString(textToCopy);
    Alert.alert('Kopiert', 'Die Notiz wurde in die Zwischenablage kopiert.');
  };

  const openEditor = (note = null) => {
    setCustomCategoryInput('');
    if (note) {
      setEditingNoteId(note.id);
      setNoteTitle(note.title);
      setNoteContent(note.content);
      setNoteCategory(note.category || '');
      setNotePinned(Boolean(note.pinned));
    } else {
      setEditingNoteId(null);
      setNoteTitle('');
      setNoteContent('');
      setNoteCategory(
        selectedCategory !== 'all' ? selectedCategory : (categories[0]?.id ?? '')
      );
      setNotePinned(false);
    }
    setEditorVisible(true);
  };

  const handleSaveNote = async () => {
    const trimmedTitle = noteTitle.trim();
    const trimmedContent = noteContent.trim();

    if (!trimmedTitle && !trimmedContent) {
      Alert.alert('Leere Notiz', 'Bitte gib mindestens einen Titel oder einen Text ein.');
      return;
    }

    const now = new Date().toISOString();

    if (editingNoteId) {
      const updated = notes.map((item) =>
        item.id === editingNoteId
          ? {
              ...item,
              title: trimmedTitle || 'Unbenannte Notiz',
              content: trimmedContent,
              category: noteCategory,
              pinned: notePinned,
              updatedAt: now,
            }
          : item
      );
      await persistNotes(updated);
    } else {
      const newNote = {
        id: Date.now().toString(),
        title: trimmedTitle || 'Unbenannte Notiz',
        content: trimmedContent,
        category: noteCategory,
        pinned: notePinned,
        createdAt: now,
        updatedAt: now,
      };
      await persistNotes([newNote, ...notes]);
    }

    setEditorVisible(false);
  };

  const confirmDeleteNote = (id) => {
    Alert.alert(
      'Notiz löschen',
      'Möchtest du diese Notiz wirklich unwiderruflich löschen?',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: async () => {
            const filtered = notes.filter((item) => item.id !== id);
            await persistNotes(filtered);
            if (editingNoteId === id) {
              setEditorVisible(false);
            }
          },
        },
      ]
    );
  };

  const togglePinStatus = async (id) => {
    const updated = notes.map((item) =>
      item.id === id ? { ...item, pinned: !item.pinned } : item
    );
    await persistNotes(updated);
  };

  const filterOptions = useMemo(() => {
    return [{ id: 'all', label: 'Alle', color: '#4F46E5' }, ...categories];
  }, [categories]);

  const filteredNotes = useMemo(() => {
    return notes
      .filter((note) => {
        const matchesCat =
          selectedCategory === 'all' || note.category === selectedCategory;
        const query = searchQuery.toLowerCase().trim();
        const matchesQuery =
          !query ||
          note.title.toLowerCase().includes(query) ||
          note.content.toLowerCase().includes(query);
        return matchesCat && matchesQuery;
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.updatedAt) - new Date(a.updatedAt);
      });
  }, [notes, selectedCategory, searchQuery]);

  const formatDate = (isoString) => {
    try {
      const date = new Date(isoString);
      return date.toLocaleDateString('de-DE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const getCategoryMeta = (catId) => {
    if (!catId) return null;
    return (
      categories.find((c) => c.id === catId) || {
        id: catId,
        label: catId,
        color: '#64748B',
      }
    );
  };

  if (isLoading) {
    return (
      <View style={[styles.centered, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.accent} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" translucent backgroundColor="transparent" />

      {/* Vollbild-Header mit ./header.png */}
      <ImageBackground
        source={require('./header.png')}
        style={styles.headerBanner}
        resizeMode="cover"
      >
        <SafeAreaView edges={['top']} style={styles.headerSafeArea}>
          <View style={styles.headerOverlayContent} />
        </SafeAreaView>
      </ImageBackground>

      {/* Suchleiste + Einstellungen-Zahnrad an passender Stelle darunter */}
      <View style={styles.searchContainer}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Text style={styles.searchIcon}>🔍</Text>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Notizen durchsuchen..."
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.textPrimary }]}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Text style={[styles.clearText, { color: theme.textMuted }]}>✕</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          onPress={() => setSettingsVisible(true)}
          style={[
            styles.iconButton,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
          accessibilityLabel="Einstellungen öffnen"
        >
          <Text style={styles.gearIcon}>⚙️</Text>
        </TouchableOpacity>
      </View>

      {/* Kategorie-Filter */}
      <View style={styles.categoryBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {filterOptions.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                onPress={() => setSelectedCategory(cat.id)}
                style={[
                  styles.categoryChip,
                  {
                    backgroundColor: active ? cat.color : theme.surface,
                    borderColor: active ? cat.color : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.categoryChipText,
                    { color: active ? '#FFFFFF' : theme.textSecondary },
                  ]}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Notizen-Liste */}
      <FlatList
        data={filteredNotes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyEmoji}>📝</Text>
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
              Keine Notizen gefunden
            </Text>
            <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
              Tippe unten rechts auf „+“, um deine erste Notiz anzulegen.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const catMeta = getCategoryMeta(item.category);
          return (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => openEditor(item)}
              style={[
                styles.noteCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: item.pinned ? theme.accent : theme.border,
                },
              ]}
            >
              <View style={styles.noteCardHeader}>
                <View style={styles.badgeRow}>
                  {catMeta && (
                    <View
                      style={[
                        styles.categoryBadge,
                        { backgroundColor: catMeta.color + '22' },
                      ]}
                    >
                      <Text style={[styles.categoryBadgeText, { color: catMeta.color }]}>
                        {catMeta.label}
                      </Text>
                    </View>
                  )}
                  {item.pinned && (
                    <View style={[styles.pinBadge, { backgroundColor: theme.pinBg }]}>
                      <Text style={[styles.pinBadgeText, { color: theme.accent }]}>
                        📌 Angepinnt
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.cardActions}>
                  <TouchableOpacity
                    onPress={() => handleCopyNote(item.title, item.content)}
                    style={styles.miniActionBtn}
                    accessibilityLabel="Notiz kopieren"
                  >
                    <Text style={{ fontSize: 15 }}>📋</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => togglePinStatus(item.id)}
                    style={styles.miniActionBtn}
                    accessibilityLabel="Notiz anpinnen"
                  >
                    <Text style={{ fontSize: 15 }}>{item.pinned ? '📍' : '📌'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => confirmDeleteNote(item.id)}
                    style={styles.miniActionBtn}
                    accessibilityLabel="Notiz löschen"
                  >
                    <Text style={{ fontSize: 15 }}>🗑️</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <Text
                numberOfLines={1}
                style={[styles.noteTitle, { color: theme.textPrimary }]}
              >
                {item.title}
              </Text>

              {item.content ? (
                <Text
                  numberOfLines={3}
                  style={[styles.notePreview, { color: theme.textSecondary }]}
                >
                  {item.content}
                </Text>
              ) : null}

              <Text style={[styles.noteDate, { color: theme.textMuted }]}>
                Zuletzt bearbeitet: {formatDate(item.updatedAt)}
              </Text>
            </TouchableOpacity>
          );
        }}
      />

      {/* Floating Action Button (+) */}
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => openEditor(null)}
        style={[styles.fab, { backgroundColor: theme.accent }]}
      >
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>

      {/* MODAL 1: NOTIZ EDITOR */}
      <Modal
        visible={editorVisible}
        animationType="slide"
        onRequestClose={() => setEditorVisible(false)}
      >
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1 }}
          >
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <TouchableOpacity onPress={() => setEditorVisible(false)}>
                <Text style={[styles.modalCancel, { color: theme.textSecondary }]}>
                  Abbrechen
                </Text>
              </TouchableOpacity>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                {editingNoteId ? 'Notiz bearbeiten' : 'Neue Notiz'}
              </Text>
              <TouchableOpacity onPress={handleSaveNote}>
                <Text style={[styles.modalSave, { color: theme.accent }]}>Speichern</Text>
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.editorBody}>
              {/* Kategorie wählen */}
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Kategorie wählen
              </Text>
              {categories.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.editorCategoriesScroll}
                >
                  {categories.map((cat) => {
                    const selected = noteCategory === cat.id;
                    return (
                      <TouchableOpacity
                        key={cat.id}
                        onPress={() => setNoteCategory(selected ? '' : cat.id)}
                        style={[
                          styles.categoryChip,
                          {
                            backgroundColor: selected ? cat.color : theme.surface,
                            borderColor: selected ? cat.color : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: selected ? '#FFFFFF' : theme.textSecondary,
                            fontWeight: '600',
                            fontSize: 13,
                          }}
                        >
                          {cat.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}

              {/* Neue Kategorie manuell eingeben */}
              <View style={styles.customCategoryRow}>
                <TextInput
                  value={customCategoryInput}
                  onChangeText={setCustomCategoryInput}
                  placeholder="Neue Kategorie eingeben..."
                  placeholderTextColor={theme.textMuted}
                  onSubmitEditing={handleAddCustomCategory}
                  returnKeyType="done"
                  style={[
                    styles.customCategoryInput,
                    {
                      color: theme.textPrimary,
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={handleAddCustomCategory}
                  style={[styles.addCategoryBtn, { backgroundColor: theme.accent }]}
                >
                  <Text style={styles.addCategoryBtnText}>+ Anlegen</Text>
                </TouchableOpacity>
              </View>

              {/* Anpinnen Option */}
              <View
                style={[
                  styles.pinToggleRow,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.pinToggleLabel, { color: theme.textPrimary }]}>
                  📌 Notiz oben anpinnen
                </Text>
                <Switch
                  value={notePinned}
                  onValueChange={setNotePinned}
                  trackColor={{ false: theme.border, true: theme.accent }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <TextInput
                value={noteTitle}
                onChangeText={setNoteTitle}
                placeholder="Titel der Notiz..."
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.titleInput,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              />

              <TextInput
                value={noteContent}
                onChangeText={setNoteContent}
                placeholder="Schreibe deine Gedanken hier auf..."
                placeholderTextColor={theme.textMuted}
                multiline
                textAlignVertical="top"
                style={[
                  styles.contentInput,
                  {
                    color: theme.textPrimary,
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              />

              {/* Notiz kopieren Button im Editor */}
              <TouchableOpacity
                onPress={() => handleCopyNote(noteTitle, noteContent)}
                style={[
                  styles.copyFullBtn,
                  { backgroundColor: theme.surface, borderColor: theme.accent },
                ]}
              >
                <Text style={[styles.copyFullBtnText, { color: theme.accent }]}>
                  📋 Notiz in Zwischenablage kopieren
                </Text>
              </TouchableOpacity>

              {editingNoteId && (
                <TouchableOpacity
                  onPress={() => confirmDeleteNote(editingNoteId)}
                  style={[styles.deleteFullBtn, { borderColor: theme.danger }]}
                >
                  <Text style={[styles.deleteFullBtnText, { color: theme.danger }]}>
                    Notiz dauerhaft löschen
                  </Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* MODAL 2: EINSTELLUNGEN, BENUTZERHANDBUCH & ENTWICKLERINFO */}
      <Modal
        visible={settingsVisible}
        animationType="slide"
        onRequestClose={() => setSettingsVisible(false)}
      >
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <View style={{ width: 60 }} />
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Einstellungen
            </Text>
            <TouchableOpacity onPress={() => setSettingsVisible(false)}>
              <Text style={[styles.modalSave, { color: theme.accent }]}>Fertig</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.settingsBody}>
            <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
              DARSTELLUNG
            </Text>
            <View
              style={[
                styles.settingsCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.settingRow}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <Text style={[styles.settingTitle, { color: theme.textPrimary }]}>
                    Dunkelmodus (Dark Mode)
                  </Text>
                  <Text style={[styles.settingDesc, { color: theme.textSecondary }]}>
                    Wechselt zwischen hellem und dunklem Farbschema. Einstellung wird dauerhaft gespeichert.
                  </Text>
                </View>
                <Switch
                  value={isDarkMode}
                  onValueChange={handleToggleDarkMode}
                  trackColor={{ false: theme.border, true: theme.accent }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </View>

            <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
              BENUTZERHANDBUCH
            </Text>
            <View
              style={[
                styles.settingsCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.manualHeading, { color: theme.textPrimary }]}>
                1. Notizen erstellen, kopieren & bearbeiten
              </Text>
              <Text style={[styles.manualText, { color: theme.textSecondary }]}>
                Tippe auf das „+“-Symbol unten rechts, um eine neue Notiz anzulegen. Mit „📋“ kopierst du eine Notiz direkt in die Zwischenablage. Zum Bearbeiten tippe einfach auf eine bestehende Karte.
              </Text>

              <Text style={[styles.manualHeading, { color: theme.textPrimary }]}>
                2. Eigene Kategorien, Anpinnen & Filtern
              </Text>
              <Text style={[styles.manualText, { color: theme.textSecondary }]}>
                Im Editor kannst du eigene Kategorien manuell eingeben und mit „+ Anlegen“ speichern. Über „📌“ heftest du wichtige Notizen nach oben, über Suche und Kategorie-Chips filterst du gezielt.
              </Text>

              <Text style={[styles.manualHeading, { color: theme.textPrimary }]}>
                3. Lokale Datenspeicherung
              </Text>
              <Text style={[styles.manualText, { color: theme.textSecondary, marginBottom: 0 }]}>
                Alle Notizen, Kategorien sowie deine Design-Auswahl werden automatisch und offline über AsyncStorage auf deinem Gerät gespeichert und bleiben nach dem Schließen der App erhalten.
              </Text>
            </View>

            <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
              ENTWICKLERINFORMATIONEN
            </Text>
            <View
              style={[
                styles.settingsCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.devRow}>
                <Text style={[styles.devLabel, { color: theme.textSecondary }]}>Entwickler</Text>
                <Text style={[styles.devValue, { color: theme.textPrimary }]}>Özgür Cetin</Text>
              </View>
              <View style={[styles.divider, { backgroundColor: theme.border }]} />
              <View style={styles.devRow}>
                <Text style={[styles.devLabel, { color: theme.textSecondary }]}>E-Mail</Text>
                <Text style={[styles.devValue, { color: theme.accent }]}>
                  ozgur.cetin@web.de
                </Text>
              </View>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <NotizenApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerBanner: {
    width: '100%',
    height: 128,
  },
  headerSafeArea: {
    flex: 1,
  },
  headerOverlayContent: {
    flex: 1,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
  },
  searchIcon: {
    fontSize: 15,
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
  },
  clearText: {
    fontSize: 16,
    paddingLeft: 8,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gearIcon: {
    fontSize: 20,
  },
  categoryBar: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  categoryChipText: {
    fontSize: 13,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 20,
    paddingBottom: 100,
  },
  noteCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 12,
  },
  noteCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  categoryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
  },
  categoryBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  pinBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pinBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  miniActionBtn: {
    padding: 4,
  },
  noteTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 4,
  },
  notePreview: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 10,
  },
  noteDate: {
    fontSize: 11,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 70,
    paddingHorizontal: 24,
  },
  emptyEmoji: {
    fontSize: 44,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  fab: {
    position: 'absolute',
    right: 22,
    bottom: 28,
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
  },
  fabText: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '400',
    marginTop: -2,
  },
  modalContainer: {
    flex: 1,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  modalCancel: {
    fontSize: 16,
  },
  modalSave: {
    fontSize: 16,
    fontWeight: '700',
  },
  editorBody: {
    padding: 20,
    paddingBottom: 40,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 8,
  },
  editorCategoriesScroll: {
    marginBottom: 12,
  },
  customCategoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  customCategoryInput: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  addCategoryBtn: {
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addCategoryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  pinToggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  pinToggleLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  titleInput: {
    fontSize: 18,
    fontWeight: '700',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  contentInput: {
    fontSize: 16,
    lineHeight: 22,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 200,
    marginBottom: 14,
  },
  copyFullBtn: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginBottom: 12,
  },
  copyFullBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  deleteFullBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  deleteFullBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  settingsBody: {
    padding: 20,
    paddingBottom: 40,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 8,
  },
  settingsCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 18,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  settingTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 4,
  },
  settingDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  manualHeading: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  manualText: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  devRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  devLabel: {
    fontSize: 14,
  },
  devValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    marginVertical: 6,
  },
});
