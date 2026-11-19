const images = import.meta.glob('@/assets/images/**/*', { eager: true, import: 'default' }) as Record<string, string>;
const img = (p: string) => images[`/src/assets/images/${p}`];
export type ImageSourcePropType = string;

const folderImages: { [key: string]: ImageSourcePropType } = {
  'class1': img('class1.jpg'),
  'class2': img('class2.jpg'),
  'class3': img('class3.jpg'),
  'class4': img('class4.jpg'),
  'class5': img('class5.jpg'),
  'class6': img('class6.jpg'),
  'class7': img('class7.jpg'),
  'class8': img('class8.jpg'),
  'class9': img('class9.jpg'),
  'class10': img('class10.jpg'),
  'class11': img('class11.jpg'),
  'class12': img('class12.jpg'),
  'prenursery': img('prenursery.png'),
  'english-firstlanguage': img('subject-images/english_fl.jpeg'),
  'english': img('subject-images/english_fl.jpeg'),
  'english-secondlanguage': img('subject-images/english_sl.jpeg'),
  'maths': img('subject-images/mathematics.jpeg'),
  'mathematics': img('subject-images/mathematics.jpeg'),
  'science': img('subject-images/science.jpeg'),
  'socialstudies': img('subject-images/social_science.jpeg'),
  'notebook': img('notebook.jpg'),
  'biology': img('subject-images/exploring_biology.jpeg'),
  'chemistry': img('subject-images/exploring_chemistry.jpeg'),
  'physics': img('subject-images/exploring_physics.jpeg'),
  'geography': img('subject-images/exploring_geography.jpeg'),
  'history': img('subject-images/history.jpeg'),
  'civics': img('subject-images/civics.jpeg'),
  'businessstudies': img('subject-images/business_studies.jpeg'),
  'hindi': img('subject-images/hindi.jpeg'),
  'politicalscience': img('subject-images/political_science.jpeg'),
  'resourcesdevelopment': img('resourcesDevelopment.jpg'),
  'sociology': img('subject-images/sociology.jpeg'),
  'economics': img('subject-images/exploring_economics.jpeg'),
  'socialscience': img('subject-images/social_science.jpeg'),
  'democracy': img('subject-images/democratic_politics.jpeg'),
  'contemporaryindia': img('subject-images/contemporary_india.jpeg'),
  'indiaandthecontemporaryworld': img('subject-images/india_and_the_contemporary_world.jpeg'),
  // Shortened folder / truncated labels without "World"
  'indiaandthecontemporary': img('subject-images/india_and_the_contemporary_world.jpeg'),
  'understandingeconomics': img('subject-images/understanding_economics.jpeg'),
  'democraticpolitics': img('subject-images/democratic_politics.jpeg'),
  'environmentalstudies': img('subject-images/environmental_studies.jpeg'),
  'prose': img('subject-images/prose.jpeg'),
  'poetry': img('subject-images/poetry.jpeg'),
  'nondetail': img('subject-images/supplementary.jpeg'),
  'non-detail': img('subject-images/supplementary.jpeg'),
  'textbookstudykannada': img('subject-images/supplementary_reading_kannada.jpeg'),
  'padyabhagakannada': img('subject-images/padyabhaga_kannada.jpeg'),
  // Kannada folder titles (normalized: lowercase + no spaces) — matches Explore labels under Class 10 Kannada
  'ಗದ್ಯಭಾಗ': img('subject-images/prose_kannada.jpeg'),
  'ಪಠ್ಯಪೂರಕಅಧ್ಯಯನ': img('subject-images/supplementary_reading_kannada.jpeg'),
  'ಪದ್ಯಭಾಗ': img('subject-images/padyabhaga_kannada.jpeg'),
  // New subjects not previously mapped
  'computerscience': img('subject-images/computer_science.jpeg'),
  'robotics': img('subject-images/robotics.jpeg'),
  'supplementary': img('subject-images/supplementary.jpeg'),
  'part1': img('subject-images/part_1.jpeg'),
  'part2': img('subject-images/part_2.jpeg'),
  // normalize() only strips whitespace, not hyphens, so "PART - 1" needs its own key.
  'part-1': img('subject-images/part_1.jpeg'),
  'part-2': img('subject-images/part_2.jpeg'),
  'englishfl': img('subject-images/english_fl.jpeg'),
  'englishsl': img('subject-images/english_sl.jpeg'),
  // "FL"/"SL" = First/Second Language, same images already used for the
  // unicode-labeled Kannada folders below (ಕನ್ನಡಪ್ರಥಮಭಾಷೆ / ಕನ್ನಡದ್ವಿತೀಯಭಾಷೆ).
  'kannadafl': img('subject-images/kannada_first_language.jpeg'),
  'kannadasl': img('subject-images/kannada_second_language.jpeg'),
  // Kannada-medium subject labels (normalized: no spaces)
  'ಅರ್ಥಶಾಸ್ತ್ರ': img('subject-images/economics_kannada.jpeg'),
  'ಇತಿಹಾಸ': img('subject-images/history_kannada.jpeg'),
  'ಕನ್ನಡದ್ವಿತೀಯಭಾಷೆ': img('subject-images/kannada_second_language.jpeg'),
  'ಕನ್ನಡಪ್ರಥಮಭಾಷೆ': img('subject-images/kannada_first_language.jpeg'),
  'ಗಣಿತ': img('subject-images/maths_kannada.jpeg'),
  'ಜೀವಶಾಸ್ತ್ರ': img('subject-images/biology_kannada.jpeg'),
  'ದ್ವಿತೀಯಭಾಷೆ': img('subject-images/second_language.jpeg'),
  'ಪರಿಸರವಿಜ್ಞಾನ': img('subject-images/environmental_science_kannada.jpeg'),
  'ಪೂರಕಓದು': img('subject-images/supplementary_reading_kannada.jpeg'),
  'ಪ್ರಥಮಭಾಷೆ': img('subject-images/first_language.jpeg'),
  'ಭೂಗೋಳಶಾಸ್ತ್ರ': img('subject-images/geography_kannada.jpeg'),
  'ಭೌತಶಾಸ್ತ್ರ': img('subject-images/physics_kannada.jpeg'),
  'ರಸಾಯನಶಾಸ್ತ್ರ': img('subject-images/chemistry_kannada.jpeg'),
  'ರಾಜ್ಯಶಾಸ್ತ್ರ': img('subject-images/political_science_kannada.jpeg'),
  'ವಿಜ್ಞಾನ': img('subject-images/science_kannada.jpeg'),
  'ವ್ಯವಹಾರಅಧ್ಯಯನ': img('subject-images/business_studies_kannada.jpeg'),
  'ಸಮಾಜವಿಜ್ಞಾನ': img('subject-images/social_science_kannada.jpeg'),
  'ಸಮಾಜಶಾಸ್ತ್ರ': img('subject-images/sociology_kannada.jpeg'),
  // Board / medium folders
  'cbseenglish': img('cbse_english.jpg'),
  'karnatakaenglish': img('state_english_medium.jpg'),
  'karnatakakannada': img('state_kannada_medium.jpg'),
  // Core Skills top-level folders (skills/Computer, skills/Grammar, skills/Physical Education)
  'computer': img('skills_computer.jpg'),
  'grammar': img('skills_grammar.jpg'),
  'physicaleducation': img('skills_physical_education.jpg'),
};

const normalize = (folderName: string) => folderName.trim().toLowerCase().replace(/\s/g, '');

export const getFolderImage = (folderName: string): ImageSourcePropType => {
  return folderImages[normalize(folderName)] || img('folder-default.png');
};

// True for class folders (class1..class12, prenursery, ...) and subject folders
// (biology, kannada, ...) — the only entries with a specific, non-default image.
// Those images already have their name baked into the artwork, unlike the generic
// folder icon, so callers can use this to decide whether a text label is still needed.
export const hasFolderImage = (folderName: string): boolean => {
  return normalize(folderName) in folderImages;
};

export default folderImages;
