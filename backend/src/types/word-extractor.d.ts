declare module "word-extractor" {
  type WordDocument = {
    getBody: () => string;
  };

  class WordExtractor {
    extract: (source: Buffer) => Promise<WordDocument>;
  }

  export default WordExtractor;
}
