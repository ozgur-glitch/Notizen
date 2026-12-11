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
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import * as FileSystemBase from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';

const FileSystem = FileSystemLegacy?.StorageAccessFramework
  ? FileSystemLegacy
  : FileSystemBase;

const STORAGE_KEYS = {
  NOTES: '@notizen_app_notes_v1',
  TRASH: '@notizen_app_trash_v1',
  THEME: '@notizen_app_dark_mode_v1',
  CATEGORIES: '@notizen_app_categories_v1',
  FONT_SIZE: '@notizen_app_font_size_v1',
};

const JSON_MIME_TYPE = 'application/json';
const TRASH_RETENTION_DAYS = 7;
const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

const FONT_SCALE_OPTIONS = [
  { id: 'small', label: 'Klein', bodySize: 13, titleSize: 16, editorBody: 14.5 },
  { id: 'medium', label: 'Mittel', bodySize: 14.5, titleSize: 17.5, editorBody: 16 },
  { id: 'large', label: 'Groß', bodySize: 16.5, titleSize: 19.5, editorBody: 18 },
];

const SORT_OPTIONS = [
  { id: 'updatedAt', label: 'Bearbeitet' },
  { id: 'createdAt', label: 'Erstellt' },
  { id: 'titleAsc', label: 'A–Z' },
  { id: 'titleDesc', label: 'Z–A' },
];

const NOTE_COLOR_OPTIONS = [
  {
    id: 'default',
    label: 'Standard',
    swatch: '#94A3B8',
    lightTint: null,
    darkTint: null,
  },
  {
    id: 'blue',
    label: 'Blau',
    swatch: '#3B82F6',
    lightTint: '#F0F7FF',
    darkTint: '#152744',
  },
  {
    id: 'green',
    label: 'Grün',
    swatch: '#10B981',
    lightTint: '#ECFDF5',
    darkTint: '#112E29',
  },
  {
    id: 'yellow',
    label: 'Gelb',
    swatch: '#F59E0B',
    lightTint: '#FFFBEB',
    darkTint: '#332711',
  },
  {
    id: 'red',
    label: 'Rot',
    swatch: '#EF4444',
    lightTint: '#FEF2F2',
    darkTint: '#33171B',
  },
];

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
  accent: '#2563EB',
  accentText: '#FFFFFF',
  danger: '#EF4444',
  pinBg: '#EFF6FF',
  headerFade: ['rgba(12, 46, 62, 0)', 'rgba(12, 46, 62, 0.35)', '#F8FAFC'],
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
  accent: '#14B8A6',
  accentText: '#0B1120',
  danger: '#F87171',
  pinBg: '#134E4A',
  headerFade: ['rgba(12, 46, 62, 0)', 'rgba(11, 29, 43, 0.65)', '#0B1120'],
};

function extractNotesFromBackupPayload(rawText) {
  const parsed = JSON.parse(rawText);
  if (Array.isArray(parsed)) {
    return {
      notes: parsed,
      trashNotes: null,
      categories: null,
      theme: null,
      fontSize: null,
    };
  }
  if (parsed && Array.isArray(parsed.notes)) {
    return {
      notes: parsed.notes,
      trashNotes: Array.isArray(parsed.trashNotes) ? parsed.trashNotes : null,
      categories: Array.isArray(parsed.categories) ? parsed.categories : null,
      theme:
        parsed.theme === 'dark' || parsed.theme === 'light'
          ? parsed.theme
          : null,
      fontSize:
        typeof parsed.fontSize === 'string' &&
        FONT_SCALE_OPTIONS.some((opt) => opt.id === parsed.fontSize)
          ? parsed.fontSize
          : null,
    };
  }
  throw new Error('Ungültiges Backup-Format');
}

function NotizenApp() {
  const insets = useSafeAreaInsets();
  const bottomSafeOffset = Math.max(insets.bottom, 16);

  const [notes, setNotes] = useState([]);
  const [trashNotes, setTrashNotes] = useState([]);
  const [categories, setCategories] = useState([]);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [fontScaleId, setFontScaleId] = useState('medium');
  const [sortBy, setSortBy] = useState('updatedAt');
  const [isLoading, setIsLoading] = useState(true);
  const [isBackupBusy, setIsBackupBusy] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  const [readerVisible, setReaderVisible] = useState(false);
  const [activeReaderNoteId, setActiveReaderNoteId] = useState(null);

  const [editorVisible, setEditorVisible] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteCategory, setNoteCategory] = useState('');
  const [noteColor, setNoteColor] = useState('default');
  const [notePinned, setNotePinned] = useState(false);

  const [trashVisible, setTrashVisible] = useState(false);

  const [settingsVisible, setSettingsVisible] = useState(false);
  const [manualExpanded, setManualExpanded] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState(null);
  const [editingCategoryName, setEditingCategoryName] = useState('');

  const theme = isDarkMode ? DARK_THEME : LIGHT_THEME;
  const fontScale =
    FONT_SCALE_OPTIONS.find((f) => f.id === fontScaleId) || FONT_SCALE_OPTIONS[1];

  useEffect(() => {
    loadAppData();
  }, []);

  const pruneExpiredTrash = (items) => {
    const cutoff = Date.now() - TRASH_RETENTION_MS;
    return items.filter((item) => {
      const deletedTime = new Date(item.deletedAt || 0).getTime();
      return !Number.isFinite(deletedTime) || deletedTime >= cutoff;
    });
  };

  const loadAppData = async () => {
    try {
      const [
        storedNotes,
        storedTrash,
        storedTheme,
        storedCategories,
        storedFontSize,
      ] = await Promise.all([
        AsyncStorage.getItem(STORAGE_KEYS.NOTES),
        AsyncStorage.getItem(STORAGE_KEYS.TRASH),
        AsyncStorage.getItem(STORAGE_KEYS.THEME),
        AsyncStorage.getItem(STORAGE_KEYS.CATEGORIES),
        AsyncStorage.getItem(STORAGE_KEYS.FONT_SIZE),
      ]);

      if (storedNotes !== null) {
        const parsedNotes = JSON.parse(storedNotes);
        if (Array.isArray(parsedNotes)) {
          setNotes(parsedNotes);
        }
      }

      if (storedTrash !== null) {
        const parsedTrash = JSON.parse(storedTrash);
        if (Array.isArray(parsedTrash)) {
          const validTrash = pruneExpiredTrash(parsedTrash);
          setTrashNotes(validTrash);
          if (validTrash.length !== parsedTrash.length) {
            await AsyncStorage.setItem(
              STORAGE_KEYS.TRASH,
              JSON.stringify(validTrash)
            );
          }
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

      if (storedFontSize !== null && typeof storedFontSize === 'string') {
        if (FONT_SCALE_OPTIONS.some((opt) => opt.id === storedFontSize)) {
          setFontScaleId(storedFontSize);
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

  const persistTrash = async (updatedTrash) => {
    setTrashNotes(updatedTrash);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.TRASH, JSON.stringify(updatedTrash));
    } catch (error) {
      Alert.alert('Fehler', 'Der Papierkorb konnte nicht aktualisiert werden.');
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

  const handleSelectFontScale = async (scaleId) => {
    setFontScaleId(scaleId);
    try {
      await AsyncStorage.setItem(STORAGE_KEYS.FONT_SIZE, scaleId);
    } catch (error) {
      // UI bleibt aktualisiert
    }
  };

  const handleCreateBackup = async () => {
    setIsBackupBusy(true);
    try {
      const payload = JSON.stringify(
        {
          app: 'notizen_app',
          exportedAt: new Date().toISOString(),
          theme: isDarkMode ? 'dark' : 'light',
          fontSize: fontScaleId,
          categories,
          notes,
          trashNotes: pruneExpiredTrash(trashNotes),
        },
        null,
        2
      );
      const stamp = new Date().toISOString().slice(0, 10);
      const baseFileName = `Notizen_Backup_${stamp}`;
      const fileName = `${baseFileName}.json`;

      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const blob = new Blob([payload], { type: JSON_MIME_TYPE });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        return;
      }

      const encoding =
        FileSystem?.EncodingType?.UTF8 ||
        FileSystemBase?.EncodingType?.UTF8 ||
        'utf8';

      if (Platform.OS === 'android' && FileSystem?.StorageAccessFramework) {
        const permissions =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permissions?.granted || !permissions?.directoryUri) {
          return;
        }

        const targetUri =
          await FileSystem.StorageAccessFramework.createFileAsync(
            permissions.directoryUri,
            baseFileName,
            JSON_MIME_TYPE
          );

        await FileSystem.writeAsStringAsync(targetUri, payload, {
          encoding,
        });

        Alert.alert(
          'Backup gespeichert',
          `Das Backup „${fileName}“ wurde gespeichert.`
        );
        return;
      }

      const baseDir =
        FileSystem?.documentDirectory ||
        FileSystem?.cacheDirectory ||
        FileSystemBase?.documentDirectory ||
        FileSystemBase?.cacheDirectory;

      if (!baseDir) {
        throw new Error('Kein Speicherverzeichnis verfügbar.');
      }

      const localUri = `${baseDir}${fileName}`;
      await FileSystem.writeAsStringAsync(localUri, payload, {
        encoding,
      });

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(localUri, {
          mimeType: JSON_MIME_TYPE,
          dialogTitle: 'Backup speichern oder teilen',
        });
      } else {
        Alert.alert(
          'Backup erstellt',
          `Das Backup wurde unter „${localUri}“ abgelegt.`
        );
      }
    } catch (e) {
      const detail = e instanceof Error && e.message ? `\n\nDetails: ${e.message}` : '';
      Alert.alert(
        'Backup-Fehler',
        `Das Backup konnte nicht erstellt oder gespeichert werden.${detail}`
      );
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleRestoreBackup = async () => {
    setIsBackupBusy(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/json', '*/*'],
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const pickedAsset = result.assets[0];
      let contentText = '';
      const encoding =
        FileSystem?.EncodingType?.UTF8 ||
        FileSystemBase?.EncodingType?.UTF8 ||
        'utf8';

      if (Platform.OS === 'web' && pickedAsset.file && pickedAsset.file.text) {
        contentText = await pickedAsset.file.text();
      } else if (FileSystem?.readAsStringAsync) {
        contentText = await FileSystem.readAsStringAsync(pickedAsset.uri, {
          encoding,
        });
      } else {
        const res = await fetch(pickedAsset.uri);
        contentText = await res.text();
      }

      const {
        notes: restoredNotes,
        trashNotes: restoredTrash,
        categories: restoredCategories,
        theme: restoredTheme,
        fontSize: restoredFontSize,
      } = extractNotesFromBackupPayload(contentText);

      Alert.alert(
        'Backup wiederherstellen',
        `${restoredNotes.length} Notizen aus dem Backup laden? Bestehende Einträge werden ersetzt.`,
        [
          { text: 'Abbrechen', style: 'cancel' },
          {
            text: 'Wiederherstellen',
            onPress: async () => {
              await persistNotes(restoredNotes);
              if (Array.isArray(restoredTrash)) {
                await persistTrash(pruneExpiredTrash(restoredTrash));
              }
              if (Array.isArray(restoredCategories)) {
                await persistCategories(restoredCategories);
                setSelectedCategory('all');
              }
              if (restoredTheme === 'dark' || restoredTheme === 'light') {
                await handleToggleDarkMode(restoredTheme === 'dark');
              }
              if (restoredFontSize) {
                await handleSelectFontScale(restoredFontSize);
              }
              Alert.alert(
                'Wiederhergestellt',
                `${restoredNotes.length} Notizen wurden erfolgreich geladen.`
              );
            },
          },
        ]
      );
    } catch (e) {
      const detail = e instanceof Error && e.message ? `\n\nDetails: ${e.message}` : '';
      Alert.alert(
        'Wiederherstellungsfehler',
        `Die ausgewählte Datei ist kein gültiges Backup.${detail}`
      );
    } finally {
      setIsBackupBusy(false);
    }
  };

  const handleAddCategory = async () => {
    const trimmed = newCategoryInput.trim();
    if (!trimmed) {
      Alert.alert('Name fehlt', 'Bitte gib einen Namen für die neue Kategorie ein.');
      return;
    }

    const existing = categories.find(
      (c) => c.label.toLowerCase() === trimmed.toLowerCase()
    );

    if (existing) {
      setNoteCategory(existing.id);
      setNewCategoryInput('');
      Alert.alert('Hinweis', `Die Kategorie „${existing.label}“ existiert bereits.`);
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
    setNewCategoryInput('');
  };

  const startRenameCategory = (cat) => {
    setEditingCategoryId(cat.id);
    setEditingCategoryName(cat.label);
  };

  const handleSaveCategoryRename = async () => {
    if (!editingCategoryId) return;
    const trimmed = editingCategoryName.trim();
    if (!trimmed) {
      Alert.alert('Ungültiger Name', 'Bitte gib einen Kategorienamen ein.');
      return;
    }

    const duplicate = categories.find(
      (c) =>
        c.id !== editingCategoryId &&
        c.label.toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      Alert.alert('Bereits vorhanden', 'Eine Kategorie mit diesem Namen existiert bereits.');
      return;
    }

    const updated = categories.map((c) =>
      c.id === editingCategoryId ? { ...c, label: trimmed } : c
    );
    await persistCategories(updated);
    setEditingCategoryId(null);
    setEditingCategoryName('');
  };

  const confirmDeleteCategory = (cat) => {
    Alert.alert(
      'Kategorie löschen',
      `Möchtest du die Kategorie „${cat.label}“ löschen? Zugehörige Notizen bleiben erhalten.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: async () => {
            const updatedCategories = categories.filter((c) => c.id !== cat.id);
            await persistCategories(updatedCategories);

            if (selectedCategory === cat.id) {
              setSelectedCategory('all');
            }
            if (noteCategory === cat.id) {
              setNoteCategory('');
            }
            if (editingCategoryId === cat.id) {
              setEditingCategoryId(null);
              setEditingCategoryName('');
            }

            const cleanedNotes = notes.map((n) =>
              n.category === cat.id ? { ...n, category: '' } : n
            );
            await persistNotes(cleanedNotes);
          },
        },
      ]
    );
  };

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

  const handleDuplicateNote = async (sourceNote) => {
    if (!sourceNote) return;
    const now = new Date().toISOString();
    const baseTitle = (sourceNote.title || 'Unbenannte Notiz').trim();
    const copyTitle = baseTitle.endsWith('(Kopie)')
      ? baseTitle
      : `${baseTitle} (Kopie)`;

    const duplicatedNote = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: copyTitle,
      content: sourceNote.content || '',
      category: sourceNote.category || '',
      color: sourceNote.color || 'default',
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };

    await persistNotes([duplicatedNote, ...notes]);
    Alert.alert('Dupliziert', `„${copyTitle}“ wurde als neue Notiz angelegt.`);
  };

  const openReader = (note) => {
    if (!note) return;
    setActiveReaderNoteId(note.id);
    setReaderVisible(true);
  };

  const openEditor = (note = null) => {
    if (note) {
      setEditingNoteId(note.id);
      setNoteTitle(note.title);
      setNoteContent(note.content);
      setNoteCategory(note.category || '');
      setNoteColor(note.color || 'default');
      setNotePinned(Boolean(note.pinned));
    } else {
      setEditingNoteId(null);
      setNoteTitle('');
      setNoteContent('');
      setNoteCategory(
        selectedCategory !== 'all' ? selectedCategory : (categories[0]?.id ?? '')
      );
      setNoteColor('default');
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
              color: noteColor || 'default',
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
        color: noteColor || 'default',
        pinned: notePinned,
        createdAt: now,
        updatedAt: now,
      };
      await persistNotes([newNote, ...notes]);
    }

    setEditorVisible(false);
  };

  const confirmMoveToTrash = (id) => {
    const target = notes.find((item) => item.id === id);
    if (!target) return;

    Alert.alert(
      'In den Papierkorb verschieben',
      `Die Notiz wird für ${TRASH_RETENTION_DAYS} Tage im Papierkorb aufbewahrt und kann dort wiederhergestellt werden.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Papierkorb',
          style: 'destructive',
          onPress: async () => {
            const remainingNotes = notes.filter((item) => item.id !== id);
            const trashedItem = {
              ...target,
              pinned: false,
              deletedAt: new Date().toISOString(),
            };
            const updatedTrash = pruneExpiredTrash([trashedItem, ...trashNotes]);

            await Promise.all([
              persistNotes(remainingNotes),
              persistTrash(updatedTrash),
            ]);

            if (activeReaderNoteId === id) {
              setReaderVisible(false);
              setActiveReaderNoteId(null);
            }
            if (editingNoteId === id) {
              setEditorVisible(false);
            }
          },
        },
      ]
    );
  };

  const handleRestoreFromTrash = async (trashId) => {
    const item = trashNotes.find((t) => t.id === trashId);
    if (!item) return;

    const { deletedAt, ...restoredNote } = item;
    const updatedTrash = trashNotes.filter((t) => t.id !== trashId);
    const updatedNotes = [
      {
        ...restoredNote,
        color: restoredNote.color || 'default',
        updatedAt: new Date().toISOString(),
      },
      ...notes,
    ];

    await Promise.all([persistNotes(updatedNotes), persistTrash(updatedTrash)]);
  };

  const confirmPermanentDelete = (trashId) => {
    Alert.alert(
      'Endgültig löschen',
      'Diese Notiz wird unwiderruflich aus dem Papierkorb entfernt.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Endgültig löschen',
          style: 'destructive',
          onPress: async () => {
            const updatedTrash = trashNotes.filter((t) => t.id !== trashId);
            await persistTrash(updatedTrash);
          },
        },
      ]
    );
  };

  const confirmEmptyTrash = () => {
    if (trashNotes.length === 0) return;
    Alert.alert(
      'Papierkorb leeren',
      'Alle Notizen im Papierkorb werden unwiderruflich gelöscht.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Leeren',
          style: 'destructive',
          onPress: async () => {
            await persistTrash([]);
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
    return [{ id: 'all', label: 'Alle', color: theme.accent }, ...categories];
  }, [categories, theme.accent]);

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

        if (sortBy === 'titleAsc') {
          return a.title.localeCompare(b.title, 'de', { sensitivity: 'base' });
        }
        if (sortBy === 'titleDesc') {
          return b.title.localeCompare(a.title, 'de', { sensitivity: 'base' });
        }
        if (sortBy === 'createdAt') {
          return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
        }
        return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
      });
  }, [notes, selectedCategory, searchQuery, sortBy]);

  const activeTrashNotes = useMemo(() => {
    return pruneExpiredTrash(trashNotes).sort(
      (a, b) => new Date(b.deletedAt || 0) - new Date(a.deletedAt || 0)
    );
  }, [trashNotes]);

  const readerNote = useMemo(
    () => notes.find((n) => n.id === activeReaderNoteId) || null,
    [notes, activeReaderNoteId]
  );

  const editorStats = useMemo(() => {
    const text = noteContent || '';
    const charCount = text.length;
    const words = text.trim() ? text.trim().split(/\s+/).filter(Boolean) : [];
    return {
      wordCount: words.length,
      charCount,
    };
  }, [noteContent]);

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

  const getDaysRemainingInTrash = (deletedAt) => {
    const deletedTime = new Date(deletedAt || 0).getTime();
    if (!Number.isFinite(deletedTime)) return TRASH_RETENTION_DAYS;
    const remainingMs = deletedTime + TRASH_RETENTION_MS - Date.now();
    return Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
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

  const getNoteColorMeta = (colorId) => {
    return (
      NOTE_COLOR_OPTIONS.find((c) => c.id === colorId) || NOTE_COLOR_OPTIONS[0]
    );
  };

  if (isLoading) {
    return (
      <View style={[styles.centered, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.accent} />
      </View>
    );
  }

  const readerColorMeta = readerNote ? getNoteColorMeta(readerNote.color) : null;
  const readerCatMeta = readerNote ? getCategoryMeta(readerNote.category) : null;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" translucent backgroundColor="transparent" />

      <ImageBackground
        source={require('./header.png')}
        style={styles.headerBanner}
        resizeMode="cover"
      >
        <LinearGradient
          colors={theme.headerFade}
          locations={[0, 0.58, 1]}
          style={styles.headerGradient}
        >
          <SafeAreaView edges={['top']} style={styles.headerSafeArea} />
        </LinearGradient>
      </ImageBackground>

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
            style={[
              styles.searchInput,
              { color: theme.textPrimary, fontSize: fontScale.bodySize },
            ]}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Text style={[styles.clearText, { color: theme.textMuted }]}>✕</Text>
            </TouchableOpacity>
          )}
        </View>

        <TouchableOpacity
          onPress={() => setTrashVisible(true)}
          style={[
            styles.iconButton,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
          accessibilityLabel="Papierkorb öffnen"
        >
          <Text style={styles.gearIcon}>🗂️</Text>
          {activeTrashNotes.length > 0 && (
            <View style={[styles.badgeCount, { backgroundColor: theme.danger }]}>
              <Text style={styles.badgeCountText}>{activeTrashNotes.length}</Text>
            </View>
          )}
        </TouchableOpacity>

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
                    { color: active ? theme.accentText : theme.textSecondary },
                  ]}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.sortBar}>
        <Text style={[styles.sortLabel, { color: theme.textMuted }]}>Sortieren:</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {SORT_OPTIONS.map((opt) => {
            const active = sortBy === opt.id;
            return (
              <TouchableOpacity
                key={opt.id}
                onPress={() => setSortBy(opt.id)}
                style={[
                  styles.sortChip,
                  {
                    backgroundColor: active ? theme.surface : 'transparent',
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sortChipText,
                    { color: active ? theme.accent : theme.textSecondary },
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={filteredNotes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: 108 + bottomSafeOffset },
        ]}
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
          const colorMeta = getNoteColorMeta(item.color);
          const tintedBg = isDarkMode
            ? colorMeta.darkTint || theme.surface
            : colorMeta.lightTint || theme.surface;
          const hasAccentColor = colorMeta.id !== 'default';

          return (
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => openReader(item)}
              style={[
                styles.noteCard,
                {
                  backgroundColor: tintedBg,
                  borderColor: item.pinned ? theme.accent : theme.border,
                  borderLeftWidth: hasAccentColor ? 5 : 1,
                  borderLeftColor: hasAccentColor
                    ? colorMeta.swatch
                    : item.pinned
                    ? theme.accent
                    : theme.border,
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
                    onPress={() => handleDuplicateNote(item)}
                    style={styles.miniActionBtn}
                    accessibilityLabel="Notiz duplizieren"
                  >
                    <Text style={{ fontSize: 15 }}>📑</Text>
                  </TouchableOpacity>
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
                    onPress={() => confirmMoveToTrash(item.id)}
                    style={styles.miniActionBtn}
                    accessibilityLabel="Notiz in Papierkorb verschieben"
                  >
                    <Text style={{ fontSize: 15 }}>🗑️</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <Text
                numberOfLines={1}
                style={[
                  styles.noteTitle,
                  { color: theme.textPrimary, fontSize: fontScale.titleSize },
                ]}
              >
                {item.title}
              </Text>

              {item.content ? (
                <Text
                  numberOfLines={3}
                  style={[
                    styles.notePreview,
                    {
                      color: theme.textSecondary,
                      fontSize: fontScale.bodySize,
                      lineHeight: Math.round(fontScale.bodySize * 1.4),
                    },
                  ]}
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

      <TouchableOpacity
        activeOpacity={0.9}
        onPress={() => openEditor(null)}
        style={[
          styles.fab,
          { backgroundColor: theme.accent, bottom: 20 + bottomSafeOffset },
        ]}
        accessibilityLabel="Neue Notiz erstellen"
      >
        <Text style={[styles.fabText, { color: theme.accentText }]}>+</Text>
      </TouchableOpacity>

      {/* MODAL 0: RUHIGE LESEANSICHT */}
      <Modal
        visible={readerVisible && Boolean(readerNote)}
        animationType="slide"
        onRequestClose={() => {
          setReaderVisible(false);
          setActiveReaderNoteId(null);
        }}
      >
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <TouchableOpacity
              onPress={() => {
                setReaderVisible(false);
                setActiveReaderNoteId(null);
              }}
            >
              <Text style={[styles.modalCancel, { color: theme.textSecondary }]}>
                Schließen
              </Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Leseansicht
            </Text>
            <TouchableOpacity
              onPress={() => {
                if (!readerNote) return;
                const target = readerNote;
                setReaderVisible(false);
                openEditor(target);
              }}
            >
              <Text style={[styles.modalSave, { color: theme.accent }]}>
                ✏️ Bearbeiten
              </Text>
            </TouchableOpacity>
          </View>

          {readerNote && (
            <ScrollView contentContainerStyle={styles.readerBody}>
              <View
                style={[
                  styles.readerSheet,
                  {
                    backgroundColor: isDarkMode
                      ? readerColorMeta?.darkTint || theme.surface
                      : readerColorMeta?.lightTint || theme.surface,
                    borderColor:
                      readerColorMeta && readerColorMeta.id !== 'default'
                        ? readerColorMeta.swatch
                        : theme.border,
                    borderLeftWidth:
                      readerColorMeta && readerColorMeta.id !== 'default' ? 5 : 1,
                    borderLeftColor:
                      readerColorMeta && readerColorMeta.id !== 'default'
                        ? readerColorMeta.swatch
                        : theme.border,
                  },
                ]}
              >
                <View style={[styles.badgeRow, { marginBottom: 12 }]}>
                  {readerCatMeta && (
                    <View
                      style={[
                        styles.categoryBadge,
                        { backgroundColor: readerCatMeta.color + '22' },
                      ]}
                    >
                      <Text
                        style={[styles.categoryBadgeText, { color: readerCatMeta.color }]}
                      >
                        {readerCatMeta.label}
                      </Text>
                    </View>
                  )}
                  {readerNote.pinned && (
                    <View style={[styles.pinBadge, { backgroundColor: theme.pinBg }]}>
                      <Text style={[styles.pinBadgeText, { color: theme.accent }]}>
                        📌 Angepinnt
                      </Text>
                    </View>
                  )}
                </View>

                <Text
                  style={[
                    styles.readerTitle,
                    {
                      color: theme.textPrimary,
                      fontSize: Math.round(fontScale.titleSize * 1.18),
                    },
                  ]}
                >
                  {readerNote.title}
                </Text>

                <Text style={[styles.readerMetaDate, { color: theme.textMuted }]}>
                  Bearbeitet: {formatDate(readerNote.updatedAt)}
                </Text>

                <View
                  style={[
                    styles.divider,
                    { backgroundColor: theme.border, marginVertical: 14 },
                  ]}
                />

                <Text
                  style={[
                    styles.readerContentText,
                    {
                      color: theme.textPrimary,
                      fontSize: fontScale.editorBody,
                      lineHeight: Math.round(fontScale.editorBody * 1.55),
                    },
                  ]}
                >
                  {readerNote.content || 'Kein Textinhalt vorhanden.'}
                </Text>
              </View>

              <View style={styles.readerActionsGrid}>
                <TouchableOpacity
                  onPress={() => handleCopyNote(readerNote.title, readerNote.content)}
                  style={[
                    styles.readerSecondaryBtn,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.readerSecondaryBtnText, { color: theme.textPrimary }]}>
                    📋 Kopieren
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => handleDuplicateNote(readerNote)}
                  style={[
                    styles.readerSecondaryBtn,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.readerSecondaryBtnText, { color: theme.textPrimary }]}>
                    📑 Duplizieren
                  </Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                onPress={() => confirmMoveToTrash(readerNote.id)}
                style={[styles.deleteFullBtn, { borderColor: theme.danger }]}
              >
                <Text style={[styles.deleteFullBtnText, { color: theme.danger }]}>
                  In den Papierkorb verschieben
                </Text>
              </TouchableOpacity>
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>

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
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Kategorie wählen (neue Kategorien unter Einstellungen → Kategorien verwalten)
              </Text>
              {categories.length > 0 ? (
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
                            color: selected ? theme.accentText : theme.textSecondary,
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
              ) : (
                <Text style={[styles.emptyCatHint, { color: theme.textMuted }]}>
                  Noch keine Kategorien vorhanden. Lege sie unter Einstellungen → Kategorien verwalten an.
                </Text>
              )}

              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
                Karten-Farbmarkierung (optional)
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.editorCategoriesScroll}
              >
                {NOTE_COLOR_OPTIONS.map((opt) => {
                  const selected = noteColor === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      onPress={() => setNoteColor(opt.id)}
                      accessibilityLabel={`Farbe ${opt.label}`}
                      style={[
                        styles.colorSwatchBtn,
                        {
                          backgroundColor: theme.surface,
                          borderColor: selected ? opt.swatch : theme.border,
                          borderWidth: selected ? 2.5 : 1,
                        },
                      ]}
                    >
                      <View
                        style={[styles.colorOptionDot, { backgroundColor: opt.swatch }]}
                      />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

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
                    fontSize: fontScale.titleSize,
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
                    fontSize: fontScale.editorBody,
                    lineHeight: Math.round(fontScale.editorBody * 1.42),
                  },
                ]}
              />

              <View style={styles.counterRow}>
                <Text style={[styles.counterText, { color: theme.textMuted }]}>
                  {editorStats.wordCount}{' '}
                  {editorStats.wordCount === 1 ? 'Wort' : 'Wörter'} ·{' '}
                  {editorStats.charCount}{' '}
                  {editorStats.charCount === 1 ? 'Zeichen' : 'Zeichen'}
                </Text>
              </View>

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
                  onPress={() => confirmMoveToTrash(editingNoteId)}
                  style={[styles.deleteFullBtn, { borderColor: theme.danger }]}
                >
                  <Text style={[styles.deleteFullBtnText, { color: theme.danger }]}>
                    In den Papierkorb verschieben
                  </Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* MODAL 2: PAPIERKORB */}
      <Modal
        visible={trashVisible}
        animationType="slide"
        onRequestClose={() => setTrashVisible(false)}
      >
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <TouchableOpacity onPress={confirmEmptyTrash}>
              <Text
                style={[
                  styles.modalCancel,
                  {
                    color:
                      activeTrashNotes.length > 0 ? theme.danger : theme.textMuted,
                  },
                ]}
              >
                Leeren
              </Text>
            </TouchableOpacity>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Papierkorb ({activeTrashNotes.length})
            </Text>
            <TouchableOpacity onPress={() => setTrashVisible(false)}>
              <Text style={[styles.modalSave, { color: theme.accent }]}>Fertig</Text>
            </TouchableOpacity>
          </View>

          <Text style={[styles.trashInfoBanner, { color: theme.textSecondary }]}>
            Gelöschte Notizen bleiben {TRASH_RETENTION_DAYS} Tage im Papierkorb und werden danach automatisch entfernt.
          </Text>

          <FlatList
            data={activeTrashNotes}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <Text style={styles.emptyEmoji}>🗂️</Text>
                <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
                  Papierkorb ist leer
                </Text>
                <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                  Gelöschte Notizen erscheinen hier und können wiederhergestellt werden.
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <View
                style={[
                  styles.noteCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[styles.noteTitle, { color: theme.textPrimary }]}
                >
                  {item.title}
                </Text>
                {item.content ? (
                  <Text
                    numberOfLines={2}
                    style={[styles.notePreview, { color: theme.textSecondary }]}
                  >
                    {item.content}
                  </Text>
                ) : null}
                <Text style={[styles.noteDate, { color: theme.textMuted, marginBottom: 10 }]}>
                  Noch {getDaysRemainingInTrash(item.deletedAt)}{' '}
                  {getDaysRemainingInTrash(item.deletedAt) === 1 ? 'Tag' : 'Tage'} im Papierkorb
                </Text>

                <View style={styles.trashActionsRow}>
                  <TouchableOpacity
                    onPress={() => handleRestoreFromTrash(item.id)}
                    style={[
                      styles.trashActionBtn,
                      { backgroundColor: theme.pinBg, borderColor: theme.accent },
                    ]}
                  >
                    <Text style={[styles.trashActionText, { color: theme.accent }]}>
                      ↩ Wiederherstellen
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => confirmPermanentDelete(item.id)}
                    style={[
                      styles.trashActionBtn,
                      { backgroundColor: 'transparent', borderColor: theme.danger },
                    ]}
                  >
                    <Text style={[styles.trashActionText, { color: theme.danger }]}>
                      🗑 Endgültig löschen
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          />
        </SafeAreaView>
      </Modal>

      {/* MODAL 3: EINSTELLUNGEN, KATEGORIEN, BACKUP, BENUTZERHANDBUCH & ENTWICKLERINFO */}
      <Modal
        visible={settingsVisible}
        animationType="slide"
        onRequestClose={() => {
          setEditingCategoryId(null);
          setEditingCategoryName('');
          setSettingsVisible(false);
        }}
      >
        <SafeAreaView style={[styles.modalContainer, { backgroundColor: theme.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
            <View style={{ width: 60 }} />
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Einstellungen
            </Text>
            <TouchableOpacity
              onPress={() => {
                setEditingCategoryId(null);
                setEditingCategoryName('');
                setSettingsVisible(false);
              }}
            >
              <Text style={[styles.modalSave, { color: theme.accent }]}>Fertig</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.settingsBody}>
            <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
              DARSTELLUNG & SCHRIFTGRÖSSE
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
                    Passt Farben und Header-Übergang an das dunkle Thema an und speichert den Zustand dauerhaft.
                  </Text>
                </View>
                <Switch
                  value={isDarkMode}
                  onValueChange={handleToggleDarkMode}
                  trackColor={{ false: theme.border, true: theme.accent }}
                  thumbColor="#FFFFFF"
                />
              </View>

              <View style={[styles.divider, { backgroundColor: theme.border, marginVertical: 14 }]} />

              <Text style={[styles.settingTitle, { color: theme.textPrimary }]}>
                Schriftgröße (Karten & Editor)
              </Text>
              <Text style={[styles.settingDesc, { color: theme.textSecondary, marginBottom: 10 }]}>
                Wähle die gewünschte Textgröße für Notizen und Editor.
              </Text>
              <View style={styles.fontSizeRow}>
                {FONT_SCALE_OPTIONS.map((opt) => {
                  const selected = fontScaleId === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      onPress={() => handleSelectFontScale(opt.id)}
                      style={[
                        styles.fontSizeBtn,
                        {
                          backgroundColor: selected ? theme.accent : theme.surfaceSecondary,
                          borderColor: selected ? theme.accent : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          color: selected ? theme.accentText : theme.textPrimary,
                          fontWeight: '700',
                          fontSize: 13,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
              KATEGORIEN VERWALTEN
            </Text>
            <View
              style={[
                styles.settingsCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.customCategoryRow}>
                <TextInput
                  value={newCategoryInput}
                  onChangeText={setNewCategoryInput}
                  placeholder="Neue Kategorie eingeben..."
                  placeholderTextColor={theme.textMuted}
                  onSubmitEditing={handleAddCategory}
                  returnKeyType="done"
                  style={[
                    styles.customCategoryInput,
                    {
                      color: theme.textPrimary,
                      backgroundColor: theme.surfaceSecondary,
                      borderColor: theme.border,
                    },
                  ]}
                />
                <TouchableOpacity
                  onPress={handleAddCategory}
                  style={[styles.addCategoryBtn, { backgroundColor: theme.accent }]}
                >
                  <Text style={[styles.addCategoryBtnText, { color: theme.accentText }]}>
                    + Anlegen
                  </Text>
                </TouchableOpacity>
              </View>

              {categories.length === 0 ? (
                <Text style={[styles.settingDesc, { color: theme.textSecondary }]}>
                  Noch keine eigenen Kategorien angelegt. Gib oben einen Namen ein und tippe auf „+ Anlegen“.
                </Text>
              ) : (
                categories.map((cat, idx) => {
                  const isEditingThis = editingCategoryId === cat.id;
                  return (
                    <View key={cat.id}>
                      {idx > 0 && (
                        <View
                          style={[styles.divider, { backgroundColor: theme.border, marginVertical: 8 }]}
                        />
                      )}
                      {isEditingThis ? (
                        <View style={styles.catEditRow}>
                          <TextInput
                            value={editingCategoryName}
                            onChangeText={setEditingCategoryName}
                            placeholder="Neuer Name..."
                            placeholderTextColor={theme.textMuted}
                            textAlignVertical="center"
                            includeFontPadding={false}
                            style={[
                              styles.catRenameInput,
                              {
                                color: theme.textPrimary,
                                backgroundColor: theme.surfaceSecondary,
                                borderColor: theme.accent,
                              },
                            ]}
                          />
                          <TouchableOpacity
                            onPress={handleSaveCategoryRename}
                            style={[styles.catSmallBtn, { backgroundColor: theme.accent }]}
                          >
                            <Text style={{ color: theme.accentText, fontWeight: '700', fontSize: 12 }}>
                              OK
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => {
                              setEditingCategoryId(null);
                              setEditingCategoryName('');
                            }}
                            style={[styles.catSmallBtn, { borderColor: theme.border, borderWidth: 1 }]}
                          >
                            <Text style={{ color: theme.textSecondary, fontWeight: '600', fontSize: 12 }}>
                              ✕
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <View style={styles.catManageRow}>
                          <View style={styles.catDotName}>
                            <View
                              style={[styles.colorDot, { backgroundColor: cat.color }]}
                            />
                            <Text
                              numberOfLines={1}
                              style={[styles.catManageLabel, { color: theme.textPrimary }]}
                            >
                              {cat.label}
                            </Text>
                          </View>
                          <View style={styles.catManageActions}>
                            <TouchableOpacity
                              onPress={() => startRenameCategory(cat)}
                              style={[styles.catActionChip, { borderColor: theme.border }]}
                            >
                              <Text style={{ color: theme.textPrimary, fontSize: 12, fontWeight: '600' }}>
                                ✏️ Umbenennen
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => confirmDeleteCategory(cat)}
                              style={[styles.catActionChip, { borderColor: theme.danger }]}
                            >
                              <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '600' }}>
                                🗑 Löschen
                              </Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </View>

            <Text style={[styles.sectionHeader, { color: theme.textSecondary }]}>
              BACKUP (.JSON)
            </Text>
            <View
              style={[
                styles.settingsCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.settingDesc, { color: theme.textSecondary, marginBottom: 12 }]}>
                Sichere alle Notizen, Kategorien, den Papierkorb und Einstellungen als JSON-Datei oder stelle ein vorhandenes Backup wieder her.
              </Text>
              <View style={styles.backupActionRow}>
                <TouchableOpacity
                  onPress={handleCreateBackup}
                  disabled={isBackupBusy}
                  style={[
                    styles.backupBtn,
                    { backgroundColor: theme.accent },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.backupBtnText, { color: theme.accentText }]}
                  >
                    {isBackupBusy ? 'Sichere...' : 'Backup erstellen'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleRestoreBackup}
                  disabled={isBackupBusy}
                  style={[
                    styles.backupBtn,
                    {
                      backgroundColor: theme.surfaceSecondary,
                      borderColor: theme.accent,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.backupBtnText, { color: theme.accent }]}
                  >
                    {isBackupBusy ? 'Lade...' : 'Wiederherstellen'}
                  </Text>
                </TouchableOpacity>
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
              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setManualExpanded((prev) => !prev)}
                style={styles.accordionHeader}
                accessibilityRole="button"
                accessibilityState={{ expanded: manualExpanded }}
              >
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={[styles.settingTitle, { color: theme.textPrimary, marginBottom: 2 }]}>
                    Benutzerhandbuch
                  </Text>
                  <Text style={[styles.settingDesc, { color: theme.textMuted }]}>
                    {manualExpanded
                      ? 'Tippe hier, um das Benutzerhandbuch einzuklappen.'
                      : 'Tippe hier zum Aufklappen.'}
                  </Text>
                </View>
                <Text style={[styles.accordionChevron, { color: theme.accent }]}>
                  {manualExpanded ? '▲' : '▼'}
                </Text>
              </TouchableOpacity>

              {manualExpanded && (
                <View style={[styles.accordionContent, { borderTopColor: theme.border }]}>
                  <Text style={[styles.manualHeading, { color: theme.textPrimary }]}>
                    1. Neue Notiz anlegen & speichern
                  </Text>
                  <Text style={[styles.manualText, { color: theme.textSecondary }]}>
                    Tippe unten rechts auf den „+“-Knopf. Gib einen Titel und/oder Text ein und tippe oben rechts auf „Speichern“.
                  </Text>

                  <Text style={[styles.manualHeading, { color: theme.textPrimary }]}>
                    2. Leseansicht, Bearbeiten, Kopieren & Duplizieren
                  </Text>
                  <Text style={[styles.manualText, { color: theme.textSecondary }]}>
                    Beim Antippen einer Notiz öffnet sich zuerst die ruhige Leseansicht – über „Bearbeiten“ gelangst du in den Editor. Mit „📑“ duplizierst du eine Notiz als Vorlage, mit „📋“ kopierst du Titel und Text in die Zwischenablage.
                  </Text>

                  <Text style={[styles.manualHeading, { color: theme.textPrimary }]}>
                    3. Farbmarkierung & oben anpinnen
                  </Text>
                  <Text style={[styles.manualText, { color: theme.textSecondary }]}>
                    Im Editor kannst du eine dezente Farbe wählen und Notizen oben anpinnen („📌“), damit sie immer oben bleiben.
                  </Text>

                  <Text style={[styles.manualHeading, { color: theme.textPrimary }]}>
                    4. Eigene Kategorien anlegen & verwalten
                  </Text>
                  <Text style={[styles.manualText, { color: theme.textSecondary }]}>
                    Öffne die Einstellungen („⚙️“) und lege unter „Kategorien verwalten“ neue Kategorien mit „+ Anlegen“ an, benenne sie um oder lösche sie. Im Notiz-Editor wählst du aus vorhandenen Kategorien aus, und auf dem Startbildschirm filterst du danach.
                  </Text>

                  <Text style={[styles.manualHeading, { color: theme.textPrimary }]}>
                    5. Suchen & Sortieren
                  </Text>
                  <Text style={[styles.manualText, { color: theme.textSecondary }]}>
                    Nutze die Suchleiste („Notizen durchsuchen...“), um Titel und Texte zu durchsuchen. Mit den Sortier-Buttons („Bearbeitet“, „Erstellt“, „A–Z“, „Z–A“) legst du die Reihenfolge fest.
                  </Text>

                  <Text style={[styles.manualHeading, { color: theme.textPrimary }]}>
                    6. Löschen & Papierkorb (7 Tage)
                  </Text>
                  <Text style={[styles.manualText, { color: theme.textSecondary }]}>
                    Über das Papierkorb-Symbol („🗑️“) auf einer Notiz, in der Leseansicht oder im Editor verschiebst du Einträge in den Papierkorb (🗂️ oben neben den Einstellungen). Dort kannst du sie {TRASH_RETENTION_DAYS} Tage lang wiederherstellen oder endgültig löschen.
                  </Text>

                  <Text style={[styles.manualHeading, { color: theme.textPrimary }]}>
                    7. Backup (.json), Dunkelmodus & Schriftgröße
                  </Text>
                  <Text style={[styles.manualText, { color: theme.textSecondary, marginBottom: 0 }]}>
                    Unter „Backup (.json)“ sicherst du alle Notizen, Kategorien, den Papierkorb sowie Design-Einstellungen als Datei und kannst sie jederzeit wieder einspielen. Alle Änderungen werden außerdem automatisch lokal auf deinem Gerät gespeichert.
                  </Text>
                </View>
              )}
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
    height: 132,
  },
  headerGradient: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  headerSafeArea: {
    flex: 1,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 10,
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
    position: 'relative',
  },
  gearIcon: {
    fontSize: 19,
  },
  badgeCount: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeCountText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  categoryBar: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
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
  sortBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 10,
  },
  sortLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginRight: 8,
  },
  sortChip: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1,
    marginRight: 6,
  },
  sortChipText: {
    fontSize: 12,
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
    gap: 6,
  },
  miniActionBtn: {
    padding: 4,
  },
  noteTitle: {
    fontWeight: '700',
    marginBottom: 4,
  },
  notePreview: {
    marginBottom: 10,
  },
  noteDate: {
    fontSize: 11,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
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
  readerBody: {
    padding: 20,
    paddingBottom: 40,
  },
  readerSheet: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
    marginBottom: 16,
  },
  readerTitle: {
    fontWeight: '800',
    marginBottom: 6,
  },
  readerMetaDate: {
    fontSize: 12,
  },
  readerContentText: {
    fontWeight: '400',
  },
  readerActionsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  readerSecondaryBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  readerSecondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  trashInfoBanner: {
    fontSize: 12,
    lineHeight: 17,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  trashActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  trashActionBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  trashActionText: {
    fontSize: 12.5,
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
    marginBottom: 16,
  },
  emptyCatHint: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 16,
  },
  colorSwatchBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  colorOptionDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  customCategoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  customCategoryInput: {
    flex: 1,
    minHeight: 42,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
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
    fontWeight: '700',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
  },
  contentInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    minHeight: 200,
    marginBottom: 6,
  },
  counterRow: {
    alignItems: 'flex-end',
    marginBottom: 14,
  },
  counterText: {
    fontSize: 12,
    fontWeight: '500',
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
  fontSizeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  fontSizeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  backupActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  backupBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  backupBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  catManageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  catDotName: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 8,
  },
  colorDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  catManageLabel: {
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  catManageActions: {
    flexDirection: 'row',
    gap: 6,
  },
  catActionChip: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  catEditRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  catRenameInput: {
    flex: 1,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    lineHeight: 18,
  },
  catSmallBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accordionChevron: {
    fontSize: 14,
    fontWeight: '700',
  },
  accordionContent: {
    borderTopWidth: 1,
    marginTop: 14,
    paddingTop: 14,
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
