# Simple Video Vault

Projectname: Video Vault 3000

## Goal 

The App should manage and play videofiles. Only selected user including the admin should have access to the videos.

The whole app is wrapped in a docker container.

## Web UI

The design should be mobile first in a flex (or grid) design. 

The UI consist of

- Header
- Content
- Footer

Beside that a simple login form as first entry for the user. The background color of the footer and header are

HEX: 032541

RGB: 3, 37, 65

HSL: 207, 91%, 13%

The content itself is white

## Header

- Name of the Website Video Vault 3000
- Menu (Login, logout , admin, profile)

if already logged in then only display logout

## Footer

- Copyright

## Pages

### Login form

This is the first page the user encounters first if he is out of session. A simple login form with username and password

### Main Page

After login the user should see all categories (e .g. Sci-Fi or Action) in a flex container. 
Each Category has an image as a thumbnal in the size of 305x171

### Movies page

The user clicks on a categories thumbnail then he'll be redirected to the movies page. Similar to categories also in Flex container form. Each
movie is represented via an image cover in thumbnail form in the size of 182x273


### Single Movie page

The user cliks on a movie then he'll be redirected to the single movie page and contains of the following columns

- Movie image cover on the left column in the size of 432x648
- On the right column beside that cover the title of the movie and the play button
- Below the title it should display all movie information
    - Plot
    - Genres
    - Director
    - Writer
    - Year
    - Cast

### Play movie page

After clicking `play` a movie player screen appears and the movie runs. The user can adjust the size of the screen and beside that he can:

- pause
- stop
- enable/disable subtitle (only if srt file is present)
- cast using chromecast

Alternativly by hovering over the cover image a play icon appears and the user should able to play the movie through this method.

### Suppported media files

- mkv
- mpeg
- wmv
- flv
- m4v
- mp4

### Profile Page

The user can view and edit his profile:

- Username
- Email
- Password

For changing the password the user must enter his previous password first, then he can change

### Admin page

Here the admin should handle

- Categories
- Movies
- Users

## Handling movies

The goal is to give the user - mainly the admin - the responsibility over managing movie data such as title, unlike jellyfin where everything comes from imdb via api call.

The source of the videofiles should be anything:

- local HDD
- external HDD or SSD

Initially the user (the admin) should define or choose a root folder where all the categories and movies are located. 

Example

```
root/
├── categorie_name/
├───├── categories_name_image.jpeg
│   ├── movies/      
│   ├─── movie_title/
│   └──── movie_title.mkv 
│   └──── movie_title_cover.jpeg
│   └──── movie_title_subtitle.srt
│   └──── movie_title_info.json
```



### Categories

Every category should have an image which is going to be displayed as a thumbnail as described above. The categories naming convention is displayed in the example above.

If the image does not exists a placeholder should be created and displayed on the categories page.

### Movies

In the category folder a movies folder should exists and in that all the movies are located there

1 movies folder has `n` movies and wrapped in a folder example

```
root/
├── adventure/
├───├── adventure_image.jpeg
│   ├── movies/      
│   ├─── indiana-jones-raiders-of-the-lost-ark/
│   └──── indiana-jones-raiders-of-the-lost-ark.mkv 
│   └──── indiana-jones-raiders-of-the-lost-ark_cover.jpeg
│   └──── indiana-jones-raiders-of-the-lost-ark_subtitle.srt
│   └──── indiana-jones-raiders-of-the-lost-ark_info.json
```


Regarding the image name the same rules apply as for the category: MOVIE_NAME.jpeg 

#### movie_title.json

This json file contains all information about a movie in the following format

```
{
    title: string,
    writer: string,
    director: string
    year: int,
    genres: string[]
    length: int
    plot: string
    cast: string[]
}
```

The information from the json file will be displayed on the single movie page

### multiple root folder

Since this app will be a docker container - multiple root folder can be declared. In the docker file these folders are simply volumes with names.

### Adding categories and movies

Since adding movies is on the file level only the user who has access can proceed the steps described in the next sub chapter.

#### Workflow

**Initial Steps**

1. On the user's operating system (or external HDD) the user creates a root folder and he builds the folder structur as described above and add a movie or multiple movies. 

2. On the web application the user login as an admin , he should go to the categories page and there he select the root folder and then via a button he should synchronize it.

**Adding Movies**

For adding a movie, the user should rip first the blu-ray or dvd copies the .mkv file and paste it
to the target `category/genre/movies/movie_title/movie_title.mkv`. 

Once this step is done, the user goes to to the categories page, select the category, where the movie was pasted before, and synchronize it.

Through the docker container the web app should recognized the source of the folders as it was defined as a volume in the docker file.

After synchronizing the categories and movie respectively are immediately visible.

## Managing User

Initially the admin already exists with the initial credentials

```
user: admin
password: admin
```

The initial admin can of course change his password later.

The password is encrypted through SHA-256 hash

For the sake of simplicity there should be either **Admin** or **view-only user**

Admin can do everything: Add categories, synhronize movies,view users, add users, delete users

The view-only user can only see and play the movies and can update his user profile. 

The admin adds a user and set an intial password which the view-only user can change it later.

## Out of scope

UI for managing the movie details such as title or plot. The goal is to create a simple system
where the user should handle it manually on the file level e. g.

- Update / Edit film json
- Adding images for movie cover
- Adding Videos
- Adding Subtitle file


No Api calls to either imdb.com or themoviedatabase.com

## Techstack

A docker container contains of 

- nextjs
- sqlite for the user management
- Styling using material UI