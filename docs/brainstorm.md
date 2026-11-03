# Videovault Web App

## General

A Web based application that manages movies that was ripped via makemkv. The goal is to have an overview over all private movie collection displaying on a webpage and also playing it.
The user ripped a blu ray or dvd film and save it under a folder of his choice

The source or the location of the folders containing the moviefile can be anything

- local computer
- external HDD or SSD

This is similar to jellyfin, but unlike jellyfin we do not want to call IMDB via api calls to get information about a movie.

The user fills the necessary movie data,

The app is primarily for private use and should only exists on the user's local private network so it cannot be shared via internet to prevent copyright infringment. 
Since the blu ray / DVDs are legally privately bought this should not be a problem to run it locally.

## What should the app do?

- Managing videofiles
- Displaying videos
- Playing videos
- Granular user management: admin can do everything e. g. Add categories, users and play video. "Normal" user can only see the categories, movies and play a movie
- Simple Login
- Manuall editing of movie info's such as title, year, actors, movie cover (admin only)
- reachable via the browser locally

## Concerns

Token cost and complexity of the app

## Tech preferences

Nextjs in a docker container including sqlite if necessary. The latter depends on how to handle user management