Right now we can only read pcm.

But seriously, many people just want to make their lossless file smaller (mostly mp3 -> mp3).

This means we need to accept multiple types of input. To do that, instead of touching the pcm reader, we will convert accepted mp3/opus file to wav immediately upon file-picking. Then store the file information into indexdb of this format

Let's say each of the line below is an entry in a new index db colelction called "decoded Audio file"
[] << bytes containing header
[] << each chunk is of "maxRead" (see pcmStream), but stored as Uint8Array so we can treat it as a file. This is not a parameter that is passed in, but an implicit confiugration. We model the IFile interface to be close to pcmStream but we have to handle underread and overread cases still.
...
[] << last chunk may not have enough to fill maxRead, but that's ok.

All use cases in the codebase is either file.slice to read samples and reading header.

This means our new IFile interface will be:

```ts
interface IFile {
    readHeader() {

    },

    slice(from: number, to: number) {

    }
}
```

IFile, depending on file type will either wrap around a simple File api (normal wav), or around an indexdb database.

# Why not in memory or in a folder

In memory -- no no too big bro (most cases no, but if it happens, the app is useless to those people).

# In Folder

User has to select a folder. Not a very good experience.