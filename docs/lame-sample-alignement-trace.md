_Code samples are copied verbatim. Simply do full-text search in this code base to find out where they are from_

# Hard-coded values

```c


    // decoder delay hard-coded values
    dec_delay = 528 + 1; /* Same value as above, actually. */
```

# The life of PCM

```c
    // samples for left and right channel stay here.
    // They are stored inside EncStateVar_t
    sample_t *in_buffer_0;
    sample_t *in_buffer_1;

    // they are later read here
    in_buffer[0] = esv->in_buffer_0;
    in_buffer[1] = esv->in_buffer_1;

```

# Granules

```c
    // this line is interesting...the output is 1152
    pcm_samples_per_frame = 576 * cfg->mode_gr;

    // where mode_gr is 
    cfg->mode_gr = cfg->samplerate_out <= 24000 ? 1 : 2; /* Number of granules per frame */
```